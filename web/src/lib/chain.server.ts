import "server-only";
import { createPublicClient, http } from "viem";
import { monadTestnet, RPC_URL } from "./config";

export const publicClient = createPublicClient({ chain: monadTestnet, transport: http(RPC_URL) });
