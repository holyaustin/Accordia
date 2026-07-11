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
  const { abi } = await provider.getClassAt(CONTRACT_ADDRESS);
  cachedContract = new Contract(abi, CONTRACT_ADDRESS, provider);
  return cachedContract;
}
