import { NextResponse } from "next/server";
import { createWalletClient, encodeFunctionData, formatEther, http, keccak256, parseEventLogs, type TransactionReceipt } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { darwinVaultAbi } from "@/lib/abi";
import { CONTRACT_ADDRESS, monadTestnet, RPC_URL, txUrl } from "@/lib/config";
import { publicClient } from "@/lib/chain.server";
import { fetchEthPrice } from "@/lib/price";
import { invalidateState } from "@/lib/state.server";
import type { EpochResult } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MODES = ["live", "crash", "rally"] as const;
type Mode = (typeof MODES)[number];

const TRANSIENT = /HTTP request failed|fetch failed|timed? ?out|timeout|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|socket|network|rate limit|429|502|503|504/i;
const RATE_LIMITED = /rate limit|Status: 429|status: 429|\b429\b/i;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const GAS_HEADROOM = 25_000n;

const mon = (wei: bigint) => Number(formatEther(wei)).toFixed(3);
function outOfGas(address: string, balance: bigint, need?: bigint) {
  const needs = need ? `, one epoch needs ~${mon(need)}` : "";
  return `Operator wallet is out of testnet MON (${mon(balance)} left${needs}). Refill ${address.slice(0, 6)}…${address.slice(-4)} from the Monad faucet.`;
}

/** viem's shortMessage for a node-side -32000 hides the reason; append the node's own text. */
function describe(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const { shortMessage, details } = e as { shortMessage?: string; details?: string };
  const head = (shortMessage ?? e.message).split("\n")[0];
  return details && !head.includes(details) ? `${head} (${details})` : head;
}

/**
 * Run fn; on a transient RPC/network error, back off 300 ms and retry once.
 * HTTP 429 (the public RPC's per-IP limit) gets a few more backed-off attempts —
 * every caller here is idempotent (pre-broadcast, or re-sending the same signed tx).
 */
async function withRetry<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const rateLimitBackoff = [300, 700, 1500];
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const text = `${(e as Error)?.name ?? ""} ${String(e)} ${(e as { details?: string })?.details ?? ""}`;
      const limited = RATE_LIMITED.test(text);
      const delay = limited ? rateLimitBackoff[attempt] : attempt === 0 && TRANSIENT.test(text) ? 300 : undefined;
      if (delay === undefined) throw e;
      console.warn(`[epoch] ${limited ? "rate-limited" : "transient error"} during ${label}, retry ${attempt + 1} in ${delay}ms`);
      await sleep(delay);
    }
  }
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { mode?: string };
  const mode = (MODES as readonly string[]).includes(body.mode ?? "") ? (body.mode as Mode) : null;
  if (!mode) return NextResponse.json({ error: "mode must be live | crash | rally" }, { status: 400 });

  const rawPk = process.env.OPERATOR_PRIVATE_KEY;
  if (!rawPk) return NextResponse.json({ error: "OPERATOR_PRIVATE_KEY not configured" }, { status: 500 });
  const account = privateKeyToAccount((rawPk.startsWith("0x") ? rawPk : `0x${rawPk}`) as `0x${string}`);
  const wallet = createWalletClient({ account, chain: monadTestnet, transport: http(RPC_URL) });

  try {
    // 1+2. Price, then build + sign locally so the send itself is a single RPC round-trip.
    // Nothing has been broadcast yet, so a transient failure here is safe to retry wholesale.
    const { newPrice, priceSource, serializedTransaction, maxCost, balance } = await withRetry("prepare", async () => {
      const [lastPrice, spot, balance] = await Promise.all([
        publicClient.readContract({ address: CONTRACT_ADDRESS, abi: darwinVaultAbi, functionName: "lastPriceUsd8" }),
        fetchEthPrice().catch(() => null),
        publicClient.getBalance({ address: account.address }),
      ]);
      let newPrice: bigint;
      let priceSource: string;
      if (mode === "live") {
        if (!spot) throw new Error("Live price feed unavailable");
        newPrice = BigInt(spot.priceUsd8);
        priceSource = `${spot.source} spot`;
      } else if (mode === "crash") {
        newPrice = (lastPrice * 90n) / 100n;
        priceSource = "last on-chain price × 0.90";
      } else {
        newPrice = (lastPrice * 112n) / 100n;
        priceSource = "last on-chain price × 1.12";
      }
      const data = encodeFunctionData({ abi: darwinVaultAbi, functionName: "runEpoch", args: [newPrice, mode] });
      const prepared = await wallet.prepareTransactionRequest({ account, to: CONTRACT_ADDRESS, data, chain: monadTestnet });
      // Monad bills the full gas LIMIT (not gas used), so keep headroom small and flat:
      // enough for the child's name/id to grow by a digit, not a 15% tax on every epoch.
      const gas = prepared.gas + GAS_HEADROOM;
      const serializedTransaction = await wallet.signTransaction({ ...prepared, gas });
      const maxCost = gas * (prepared.maxFeePerGas ?? prepared.gasPrice ?? 0n);
      return { newPrice, priceSource, serializedTransaction, maxCost, balance };
    });
    const hash = keccak256(serializedTransaction);

    // The node rejects an underfunded tx with a bare -32000 that viem renders as
    // "Missing or invalid parameters" — check first and say what is actually wrong.
    if (balance < maxCost) {
      return NextResponse.json({ error: outOfGas(account.address, balance, maxCost), code: "OPERATOR_OUT_OF_GAS" }, { status: 503 });
    }

    // 3. Send. Prefer eth_sendRawTransactionSync (EIP-7966): receipt in the same round-trip.
    // Every retry below re-broadcasts the SAME signed tx (same nonce, same hash), so it can
    // never produce a second epoch — at worst the node answers "already known".
    const t0 = Date.now();
    let receipt: TransactionReceipt;
    let usedSyncRpc = false;
    try {
      receipt = await withRetry("sync send", () => publicClient.sendRawTransactionSync({ serializedTransaction, timeout: 10_000 }));
      usedSyncRpc = true;
    } catch (syncErr) {
      console.warn("[epoch] eth_sendRawTransactionSync failed, falling back:", String(syncErr).slice(0, 400));
      receipt = await withRetry("send", async () => {
        try {
          await publicClient.sendRawTransaction({ serializedTransaction });
        } catch (e) {
          // The sync call (or a previous attempt) may already have landed the tx.
          if (!/known|already|nonce too low/i.test(String(e))) throw e;
        }
        return publicClient.waitForTransactionReceipt({ hash, pollingInterval: 150, timeout: 30_000 });
      });
    }
    const latencyMs = Date.now() - t0;
    invalidateState(); // next /api/state read must include this epoch

    if (receipt.status !== "success") {
      return NextResponse.json({ error: "runEpoch reverted", txHash: hash, explorerUrl: txUrl(hash) }, { status: 500 });
    }

    const [done] = parseEventLogs({ abi: darwinVaultAbi, logs: receipt.logs, eventName: "EpochCompleted" });
    const result: EpochResult = {
      txHash: receipt.transactionHash,
      blockNumber: Number(receipt.blockNumber),
      latencyMs,
      usedSyncRpc,
      newPriceUsd: Number(newPrice) / 1e8,
      explorerUrl: txUrl(receipt.transactionHash),
      mode,
      epoch: Number(done?.args.epoch ?? 0n),
      eliminatedId: Number(done?.args.eliminatedAgentId ?? 0n),
      spawnedId: Number(done?.args.spawnedAgentId ?? 0n),
      priceDeltaBps: Number(done?.args.priceDeltaBps ?? 0n),
      priceSource,
    };
    return NextResponse.json(result);
  } catch (e) {
    console.error("[epoch] failed:", e);
    let msg = describe(e);
    if (/insufficient|funds|balance/i.test(msg)) {
      const bal = await publicClient.getBalance({ address: account.address }).catch(() => null);
      if (bal !== null) msg = outOfGas(account.address, bal);
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
