'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useWallet } from './WalletProvider';

function truncateAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function Header() {
  const { address, connecting, connect } = useWallet();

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

  return (
    <header className="flex items-center justify-between border-b border-line px-7 py-5">
      <Link href="/" className="flex items-center gap-3">
        <Image src="/logo.svg" alt="Accordia" width={32} height={32} />
        <div>
          <span className="text-[16px] font-bold text-white">Accordia</span>
          <span className="ml-1 text-[12px] text-text-dim">
            / Testnet Settlement Console
          </span>
        </div>
      </Link>

      {address ? (
        <div className="flex items-center gap-2 font-mono text-[12px] text-text-dim">
          <span className="h-[7px] w-[7px] rounded-full bg-purple shadow-[0_0_6px_var(--color-purple)]" />
          {truncateAddress(address)}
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
