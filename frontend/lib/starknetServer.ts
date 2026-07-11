import { RpcProvider, Contract } from 'starknet';
import { CONTRACT_ADDRESS, RPC_URL } from './constants';

/**
 * Server-side only. Next.js API routes run in Node, not the browser, so this
 * file can safely use a plain RpcProvider — no wallet, no window object.
 *
 * We fetch the ABI live from the chain (provider.getClassAt) instead of
 * hand-writing a JSON ABI file — avoids the kind of manual-serialization
 * mistake (array![].span()) that caused a real bug earlier in this project.
 */
let cachedContract: Contract | null = null;

export async function getReadOnlyContract(): Promise<Contract> {
  if (cachedContract) return cachedContract;

  const provider = new RpcProvider({ nodeUrl: RPC_URL });

  // FIX: getClassAt's default block identifier is 'pending', which this
  // RPC version rejects with -32602 "Invalid block id" — the same root
  // cause hit and fixed in Header.tsx's balance calls. getClassAt takes
  // the block identifier as a second positional argument (not an options
  // object, unlike Contract.call).
  const { abi } = await provider.getClassAt(CONTRACT_ADDRESS, 'latest');

  cachedContract = new Contract(abi, CONTRACT_ADDRESS, provider);
  return cachedContract;
}