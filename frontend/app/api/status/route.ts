import { NextRequest, NextResponse } from 'next/server';
import { getReadOnlyContract } from '@/lib/starknetServer';

/**
 * GET /api/status?tradeId=1
 *
 * Real backend processing: queries the deployed contract's chain state
 * server-side and returns clean JSON. Read-only, no wallet involved — the
 * right kind of call for an API route rather than the browser.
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

    const [statusRaw, feeRaw] = await Promise.all([
      contract.get_trade_status(tradeId),
      contract.get_settlement_fee(tradeId),
    ]);

    const status = Number(statusRaw);
    const statusLabel =
      { 0: 'open', 1: 'settled', 2: 'reclaimed', 255: 'never_opened' }[status] ??
      'unknown';

    return NextResponse.json({
      tradeId,
      status,
      statusLabel,
      settlementFee: feeRaw.toString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: 'Failed to read trade status', detail: (err as Error).message },
      { status: 502 }
    );
  }
}
