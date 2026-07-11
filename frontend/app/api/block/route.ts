import { NextResponse } from 'next/server';
import { RpcProvider } from 'starknet';
import { RPC_URL } from '@/lib/constants';

/**
 * GET /api/block
 * Fetches the current block and a suggested timeout_block (current + 100).
 */
export async function GET() {
  try {
    const provider = new RpcProvider({ nodeUrl: RPC_URL });
    const block = await provider.getBlockLatestAccepted();

    return NextResponse.json({
      currentBlock: block.block_number,
      suggestedTimeoutBlock: block.block_number + 100,
    });
  } catch (err) {
    return NextResponse.json(
      { error: 'Failed to fetch current block', detail: (err as Error).message },
      { status: 502 }
    );
  }
}
