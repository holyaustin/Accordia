'use client';

import { createContext, useContext, useState, ReactNode } from 'react';
import type { WalletAccount } from 'starknet';

type WalletContextValue = {
  walletAccount: WalletAccount | null;
  address: string | null;
  connecting: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
};

const WalletContext = createContext<WalletContextValue | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [walletAccount, setWalletAccount] = useState<WalletAccount | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  async function connect() {
    setConnecting(true);
    try {
      // Dynamic imports: get-starknet/starknet.js touch `window`, so they
      // must not be evaluated during Next.js's server-side render pass.
      const { connect: connectWallet } = await import('@starknet-io/get-starknet');
      const { WalletAccount: WalletAccountClass, RpcProvider } = await import('starknet');
      const { RPC_URL } = await import('@/lib/constants');

      const selectedWalletSWO = await connectWallet({ modalMode: 'alwaysAsk' });
      if (!selectedWalletSWO) {
        throw new Error('No wallet selected.');
      }

      // WalletAccount.connect() expects an actual ProviderInterface instance
      // (not a raw { nodeUrl } object literal, even though that shorthand
      // shows up in some docs examples) — construct the provider explicitly.
      // This was a real build error caught during this project's development.
      const provider = new RpcProvider({ nodeUrl: RPC_URL });
      const account = await WalletAccountClass.connect(provider, selectedWalletSWO);
      setWalletAccount(account);
      setAddress(account.address);
    } catch (err) {
      throw err;
    } finally {
      setConnecting(false);
    }
  }

  function disconnect() {
    setWalletAccount(null);
    setAddress(null);
  }

  return (
    <WalletContext.Provider value={{ walletAccount, address, connecting, connect, disconnect }}>
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error('useWallet must be used inside <WalletProvider>');
  }
  return ctx;
}