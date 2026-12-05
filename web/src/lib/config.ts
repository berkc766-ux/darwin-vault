import { defineChain } from "viem";

// Defaults point at the live deployment so a fresh Vercel deploy works with zero config.
export const RPC_URL = process.env.NEXT_PUBLIC_MONAD_RPC_URL || "https://testnet-rpc.monad.xyz";
export const CHAIN_ID = Number(process.env.NEXT_PUBLIC_MONAD_CHAIN_ID || 10143);
export const EXPLORER_URL = (process.env.NEXT_PUBLIC_MONAD_EXPLORER_URL || "https://testnet.monadscan.com").replace(/\/$/, "");
export const CONTRACT_ADDRESS = (process.env.NEXT_PUBLIC_CONTRACT_ADDRESS ||
  "0x7d96BcD574eEE1B429D326d65095E8B21DDbE599") as `0x${string}`;

export const monadTestnet = defineChain({
  id: CHAIN_ID,
  name: "Monad Testnet",
  nativeCurrency: { name: "Monad", symbol: "MON", decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  blockExplorers: { default: { name: "MonadScan", url: EXPLORER_URL } },
  // Canonical Multicall3 (deployed on Monad Testnet at block 251449).
  contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11", blockCreated: 251449 } },
  testnet: true,
});

/** Visitors may start one round per this many seconds; the admin key has no limit. */
export const ROUND_COOLDOWN_S = 30;

export const txUrl = (hash: string) => `${EXPLORER_URL}/tx/${hash}`;
export const addressUrl = (addr: string) => `${EXPLORER_URL}/address/${addr}`;
