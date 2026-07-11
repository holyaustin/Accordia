import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';

/**
 * POST /api/disclosure   — issue a viewing key + encrypted trade summary
 * GET  /api/disclosure?token=... — decrypt and return the report
 *
 * Genuine server-side processing (AES-256-GCM), no wallet involved.
 *
 * HONEST CAVEAT: storage is an in-memory Map — fine for `next dev` on one
 * process, but would need a real datastore (Redis/Postgres) before
 * deploying to a serverless platform where memory isn't guaranteed to
 * persist between requests.
 */

type DisclosureRecord = {
  keyHex: string;
  encryptedReport: string;
  createdAt: string;
};

const disclosures = new Map<string, DisclosureRecord>();

function encryptWithKey(key: Buffer, plaintextObj: unknown): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(plaintextObj), 'utf-8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString('base64');
}

function decryptWithKey(key: Buffer, payloadB64: string): unknown {
  const buf = Buffer.from(payloadB64, 'base64');
  const iv = buf.subarray(0, 12);
  const authTag = buf.subarray(12, 28);
  const encrypted = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return JSON.parse(decrypted.toString('utf-8'));
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { tradeId, counterpartyAddress, summary } = body;

    if (!tradeId || !counterpartyAddress) {
      return NextResponse.json(
        { error: 'tradeId and counterpartyAddress are required' },
        { status: 400 }
      );
    }

    // MOCK: real STRK20 viewing keys are derived on-chain / client-side —
    // see the main project's BUILD_GUIDE.md Phase 5. Stand-in using real
    // AES-256-GCM so the encryption flow itself is genuine.
    const rawKey = crypto.randomBytes(32);
    const disclosureToken = 'dt_' + crypto.randomBytes(12).toString('hex');

    const encryptedReport = encryptWithKey(rawKey, {
      tradeId,
      counterpartyAddress,
      summary: summary ?? 'Trade settlement confirmation',
      issuedAt: new Date().toISOString(),
    });

    disclosures.set(disclosureToken, {
      keyHex: rawKey.toString('hex'),
      encryptedReport,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({
      disclosureToken,
      reportUrl: `/api/disclosure?token=${disclosureToken}`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: 'Failed to issue disclosure', detail: (err as Error).message },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token');
  if (!token) {
    return NextResponse.json({ error: 'token query parameter is required' }, { status: 400 });
  }

  const record = disclosures.get(token);
  if (!record) {
    return NextResponse.json(
      { error: 'Disclosure not found (or the server restarted — see the in-memory-storage caveat at the top of this file)' },
      { status: 404 }
    );
  }

  try {
    const decrypted = decryptWithKey(Buffer.from(record.keyHex, 'hex'), record.encryptedReport);
    return NextResponse.json({ decryptedReport: decrypted });
  } catch (err) {
    return NextResponse.json(
      { error: 'Failed to decrypt report', detail: (err as Error).message },
      { status: 500 }
    );
  }
}
