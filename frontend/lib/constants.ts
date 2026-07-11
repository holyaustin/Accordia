/**
 * Shared constants. Centralized here so the deployed contract address only
 * needs to change in one place if you redeploy.
 */

// The real contract deployed and verified during this project's development
// — see the main accordia project's README.md "Live Deployment" section.
export const CONTRACT_ADDRESS =
  '0x04b5aa0c7030898d776b64a98ea89337a064a6ae3b76d4263455499686b41084';

// ----------------------------------------------------------------------------
// RPC_URL — now read from env instead of a hardcoded guessed public
// endpoint. The previous hardcoded blastapi URL was the root cause of the
// "Failed to fetch" errors on getChainId()/balanceOf() — either dead or
// CORS-blocking direct browser requests, never fully diagnosed since a
// proper API key resolves it either way.
//
// Set NEXT_PUBLIC_RPC_URL in frontend/.env.local (see .env.local.example).
// Must be NEXT_PUBLIC_-prefixed because this value is read in the browser
// (WalletProvider.tsx, Header.tsx), not just on the server — a bare
// RPC_URL env var without that prefix would be undefined client-side.
//
// Failing loudly here (rather than silently falling back to the old
// broken guess) means a missing env var shows up immediately as a clear
// thrown error instead of a confusing repeat of the original bug.
// ----------------------------------------------------------------------------
if (!process.env.NEXT_PUBLIC_RPC_URL) {
  throw new Error(
    'NEXT_PUBLIC_RPC_URL is not set. Copy .env.local.example to .env.local ' +
      'and fill in your own RPC provider key, then restart `npm run dev`.'
  );
}

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL;

export const VOYAGER_URL = `https://sepolia.voyager.online/contract/${CONTRACT_ADDRESS}`;