/**
 * Shared constants. Centralized here so the deployed contract address only
 * needs to change in one place if you redeploy.
 */

// The real contract deployed and verified during this project's development
// — see the main accordia project's README.md "Live Deployment" section.
export const CONTRACT_ADDRESS =
  '0x04b5aa0c7030898d776b64a98ea89337a064a6ae3b76d4263455499686b41084';

// Public Sepolia RPC endpoint. If you hit the RPC spec-version issue
// documented in BUILD_GUIDE.md (a real issue this project hit — one public
// provider was ahead of what the client tooling supported), swap this for a
// specific provider you've already verified with `sncast get spec-version`.
export const RPC_URL = 'https://starknet-sepolia.public.blastapi.io/rpc/v0_8';

export const VOYAGER_URL = `https://sepolia.voyager.online/contract/${CONTRACT_ADDRESS}`;
