import { NextRequest, NextResponse } from 'next/server';
import { getReadOnlyContract } from '@/lib/starknetServer';

/**
 * GET /api/status?tradeId=1
 *
 * Real backend processing: queries the deployed contract's chain state
 * server-side and returns clean JSON. Read-only, no wallet involved.
 */
export async function GET(request: NextRequest) {
  const tradeId = request.nextUrl.searchParams.get('tradeId');

  if (!tradeId) {
    return NextResponse.json(
      { error: 'tradeId query parameter is required' },
      { status: 400 }
    );
  }

  try {
    const contract = await getReadOnlyContract();

    // FIX: using contract.call() with an explicit blockIdentifier instead
    // of the auto-generated contract.get_trade_status(tradeId) proxy —
    // the same fix already proven necessary and working for the header's
    // balance calls (the proxy methods in this version either reject a
    // second/options argument, or fall back to the 'pending' block tag
    // this RPC version rejects). Applied here preemptively rather than
    // waiting to hit the identical error a second time.
    const [statusRaw, feeRaw] = await Promise.all([
      contract.call('get_trade_status', [tradeId], { blockIdentifier: 'latest' }),
      contract.call('get_settlement_fee', [tradeId], { blockIdentifier: 'latest' }),
    ]);

    const status = Number(statusRaw);
    const statusLabel =
      { 0: 'open', 1: 'settled', 2: 'reclaimed', 255: 'never_opened' }[status] ??
      'unknown';

    return NextResponse.json({
      tradeId,
      status,
      statusLabel,
      settlementFee: (feeRaw as bigint).toString(),
    });
  } catch (err) {
    console.error('[Accordia] /api/status failed:', err);
    return NextResponse.json(
      { error: 'Failed to read trade status', detail: (err as Error).message },
      { status: 502 }
    );
  }
}