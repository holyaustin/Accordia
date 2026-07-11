'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useWallet } from './WalletProvider';

function truncateAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

// Well-known ETH ERC20 address — the same across Starknet mainnet and
// Sepolia. Used here as the balance shown in the dropdown. Swap for the
// STRK token address if you'd rather show that balance instead.
const ETH_TOKEN_ADDRESS =
  '0x049d36570d4e46f48e99674bd3fcc84644ddd6b96f7c741b1562b82f9e004dc7';

// Minimal inline ABI — just balanceOf. Avoids depending on getClassAt()
// for a well-known, stable ERC20 interface.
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
  '0x534e5f4d41494e': 'Mainnet',
  '0x534e5f5345504f4c4941': 'Sepolia',
};

export function Header() {
  const { address, walletAccount, connecting, connect, disconnect } = useWallet();
  const [menuOpen, setMenuOpen] = useState(false);
  const [network, setNetwork] = useState<string>('…');
  const [balance, setBalance] = useState<string>('…');
  const menuRef = useRef<HTMLDivElement>(null);

  // Close the dropdown when clicking outside it.
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch network + balance once a wallet is connected.
  // NOTE: getChainId()'s exact return shape and the ERC20 ABI above have
  // not been verified against a live wallet session — if this shows
  // "Unknown network" or the balance call fails, that's the first thing
  // to debug against the real error, same pattern as everything else in
  // this project so far.
  useEffect(() => {
    if (!walletAccount || !address) {
      setNetwork('…');
      setBalance('…');
      return;
    }

    (async () => {
      try {
        const chainId = await walletAccount.getChainId();
        setNetwork(CHAIN_ID_LABELS[chainId as string] ?? 'Unknown network');
      } catch {
        setNetwork('Unknown network');
      }

      try {
        const { Contract } = await import('starknet');
        const token = new Contract(ERC20_BALANCE_ABI, ETH_TOKEN_ADDRESS, walletAccount);
        const result = await token.balanceOf(address);
        const raw = (result as { balance?: bigint } | bigint) as bigint;
        const wei = typeof raw === 'bigint' ? raw : BigInt((raw as { balance: bigint }).balance ?? 0);
        const eth = Number(wei) / 1e18;
        setBalance(`${eth.toFixed(4)} ETH`);
      } catch {
        setBalance('Unavailable');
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
            <div className="absolute right-0 top-[calc(100%+8px)] w-56 rounded-md border border-line bg-panel-raised p-3 shadow-lg">
              <div className="mb-2 flex items-center justify-between text-[11px]">
                <span className="text-text-dim">Network</span>
                <span className="rounded bg-purple/15 px-2 py-0.5 font-mono text-purple">
                  {network}
                </span>
              </div>
              <div className="mb-3 flex items-center justify-between text-[11px]">
                <span className="text-text-dim">Balance</span>
                <span className="font-mono text-white">{balance}</span>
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