'use client';

import { useWallet } from './WalletProvider';
import { OpenTradePanel } from './OpenTradePanel';
import { DepositLegPanel } from './DepositLegPanel';
import { SettlePanel } from './SettlePanel';
import { StatusPanel } from './StatusPanel';
import { BlockHelperPanel } from './BlockHelperPanel';
import { DisclosurePanel } from './DisclosurePanel';

export function DashboardContent() {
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

  // Status/block/disclosure are read-only or server-side — genuinely
  // useful even before a wallet is connected, so they're always shown.
  // Only the wallet-signed panels (Open Trade / Deposit Leg / Settle) are
  // gated, since those literally cannot function without a signer.
  if (!address) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-6">
        <div className="data-panel mx-auto mb-6 max-w-lg px-8 py-12 text-center">
          <h2 className="mb-2 text-[20px] font-bold text-white">
            Connect your wallet to trade
          </h2>
          <p className="mb-6 text-[13px] leading-relaxed text-text-dim">
            Opening a trade, depositing a leg, and settling all require a
            signature from your own wallet — this console never holds funds
            on your behalf.
          </p>
          <button
            onClick={handleConnect}
            disabled={connecting}
            className="rounded-lg bg-gradient-to-r from-purple to-purple-deep px-8 py-3 font-mono text-[13px] font-bold text-white shadow-[0_0_25px_rgba(168,85,247,0.4)] disabled:opacity-60"
          >
            {connecting ? 'Connecting…' : 'Connect Wallet'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <BlockHelperPanel />
          <StatusPanel />
        </div>
        <div className="mt-6">
          <DisclosurePanel />
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <div className="grid grid-cols-1 gap-px bg-line md:grid-cols-2">
        <OpenTradePanel />
        <DepositLegPanel />
        <SettlePanel />
        <StatusPanel />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
        <BlockHelperPanel />
        <DisclosurePanel />
      </div>
    </main>
  );
}
