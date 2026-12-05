import "server-only";
import { createPublicClient, http } from "viem";
import { monadTestnet, RPC_URL } from "./config";

// The public Monad RPC rate-limits per IP, so keep HTTP requests to a minimum:
// concurrent readContract calls are folded into one Multicall3 eth_call.
export const publicClient = createPublicClient({
  chain: monadTestnet,
  transport: http(RPC_URL, { retryCount: 3, retryDelay: 250 }),
  batch: { multicall: true },
});
