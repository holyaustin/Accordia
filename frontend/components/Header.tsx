'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { WalletAccount } from 'starknet';
import { useWallet } from './WalletProvider';

function truncateAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

// Both confirmed against https://docs.starknet.io/learn/cheatsheets/chain-info
// — same addresses on both Starknet mainnet and Sepolia.
const ETH_TOKEN_ADDRESS =
  '0x049d36570d4e46f48e99674bd3fcc84644ddd6b96f7c741b1562b82f9e004dc7';
const STRK_TOKEN_ADDRESS =
  '0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d';

const ERC20_BALANCE_ABI = [
  {
    type: 'function',
    name: 'balanceOf',
    inputs: [{ name: 'account', type: 'core::starknet::contract_address::ContractAddress' }],
    outputs: [{ type: 'core::integer::u256' }],
    state_mutability: 'view',
  },
];

const CHAIN_ID_LABELS: Record<string, string> = {
  '0x534e5f4d41494e': 'Starknet Mainnet',
  '0x534e5f5345504f4c4941': 'Starknet Sepolia',
};

/**
 * Fetches one ERC20 balance and formats it. Shared by both ETH and STRK
 * so the Contract.call() fix (see comment below) only has to exist once.
 */
async function fetchTokenBalance(
  walletAccount: WalletAccount,
  tokenAddress: string,
  ownerAddress: string,
  symbol: string
): Promise<string> {
  const { Contract } = await import('starknet');
  const token = new Contract(ERC20_BALANCE_ABI, tokenAddress, walletAccount);

  // FIX: the auto-generated `token.balanceOf(address, options)` proxy only
  // accepts exactly the ABI-defined arguments in this version — passing a
  // second (options) argument throws "Invalid number of arguments,
  // expected 1 arguments, but got 2" (confirmed by a real stack trace
  // pointing at Contract.call -> getCalldata's arg-count validation). The
  // lower-level .call() method takes args and options as two separate
  // parameters instead, and blockIdentifier: 'latest' avoids a separate
  // "Invalid block id" error from the default 'pending' tag.
  const result = await token.call('balanceOf', [ownerAddress], { blockIdentifier: 'latest' });
  console.log(`[Accordia] raw balanceOf() result for ${symbol}:`, result);

  let wei: bigint;
  if (typeof result === 'bigint') {
    wei = result;
  } else if (typeof result === 'object' && result !== null && 'balance' in result) {
    wei = BigInt((result as { balance: bigint }).balance);
  } else if (typeof result === 'object' && result !== null && 'low' in result) {
    const r = result as { low: bigint; high: bigint };
    wei = r.low + (r.high << 128n);
  } else {
    throw new Error(`Unrecognized balanceOf() return shape: ${JSON.stringify(result)}`);
  }

  const formatted = Number(wei) / 1e18;
  return `${formatted.toFixed(4)} ${symbol}`;
}

export function Header() {
  const { address, walletAccount, connecting, connect, disconnect } = useWallet();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [network, setNetwork] = useState<string>('…');
  const [ethBalance, setEthBalance] = useState<string>('…');
  const [strkBalance, setStrkBalance] = useState<string>('…');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!walletAccount || !address) {
      setNetwork('…');
      setEthBalance('…');
      setStrkBalance('…');
      return;
    }

    (async () => {
      try {
        const chainId = await walletAccount.getChainId();
        setNetwork(CHAIN_ID_LABELS[chainId as string] ?? `Unrecognized (${chainId})`);
      } catch (err) {
        console.error('[Accordia] getChainId() failed:', err);
        setNetwork(`Error: ${(err as Error).message.slice(0, 40)}`);
      }

      try {
        const eth = await fetchTokenBalance(walletAccount, ETH_TOKEN_ADDRESS, address, 'ETH');
        setEthBalance(eth);
      } catch (err) {
        console.error('[Accordia] ETH balanceOf() failed:', err);
        setEthBalance(`Error: ${(err as Error).message.slice(0, 40)}`);
      }

      try {
        const strk = await fetchTokenBalance(walletAccount, STRK_TOKEN_ADDRESS, address, 'STRK');
        setStrkBalance(strk);
      } catch (err) {
        console.error('[Accordia] STRK balanceOf() failed:', err);
        setStrkBalance(`Error: ${(err as Error).message.slice(0, 40)}`);
      }
    })();
  }, [walletAccount, address]);

  async function handleConnect() {
    try {
      await connect();
    } catch (err) {
      alert(
        'Wallet connection failed: ' +
          (err as Error).message +
          '\n\nMake sure Argent X or Braavos is installed and set to Sepolia testnet.'
      );
    }
  }

  function handleLogout() {
    disconnect();
    setMenuOpen(false);
    router.push('/');
  }

  return (
    <header className="flex items-center justify-between border-b border-line px-4 py-5 sm:px-7">
      <Link href="/" className="flex items-center gap-3">
        <Image src="/logo.svg" alt="Accordia" width={32} height={32} />
        <div>
          <span className="text-[16px] font-bold text-white">Accordia</span>
          <span className="ml-1 hidden text-[12px] text-text-dim sm:inline">
            / private OTC settlement desk
          </span>
        </div>
      </Link>

      {address ? (
        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setMenuOpen((v: boolean) => !v)}
            className="flex items-center gap-2 rounded-md border border-line bg-panel-raised px-3 py-2 font-mono text-[12px] text-text-dim hover:border-purple"
          >
            <span className="h-[7px] w-[7px] rounded-full bg-purple shadow-[0_0_6px_var(--color-purple)]" />
            {truncateAddress(address)}
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-[calc(100%+8px)] w-64 rounded-md border border-line bg-panel-raised p-3 shadow-lg">
              <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="shrink-0 text-text-dim">Network</span>
                <span className="truncate rounded bg-purple/15 px-2 py-0.5 font-mono text-purple">
                  {network}
                </span>
              </div>
              <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="shrink-0 text-text-dim">ETH Balance</span>
                <span className="truncate font-mono text-white">{ethBalance}</span>
              </div>
              <div className="mb-3 flex items-center justify-between gap-2 text-[11px]">
                <span className="shrink-0 text-text-dim">STRK Balance</span>
                <span className="truncate font-mono text-white">{strkBalance}</span>
              </div>
              <button
                onClick={handleLogout}
                className="w-full rounded-md border border-warn/40 py-2 font-mono text-[12px] font-bold text-warn hover:bg-warn/10"
              >
                Log out
              </button>
            </div>
          )}
        </div>
      ) : (
        <button
          onClick={handleConnect}
          disabled={connecting}
          className="rounded-md bg-gradient-to-r from-purple to-purple-deep px-[18px] py-[10px] font-mono text-[13px] font-bold text-white shadow-[0_0_20px_rgba(168,85,247,0.35)] transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {connecting ? 'Connecting…' : 'Connect Wallet'}
        </button>
      )}
    </header>
  );
}