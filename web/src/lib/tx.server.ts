import "server-only";
import { createWalletClient, formatEther, http, keccak256, type Hex, type TransactionReceipt } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { publicClient } from "./chain.server";
import { CONTRACT_ADDRESS, monadTestnet, RPC_URL } from "./config";

/**
 * Shared operator transaction path for /api/epoch and /api/season: sign locally, check the
 * wallet can pay, send with eth_sendRawTransactionSync (receipt in one round-trip), fall back
 * to send + receipt poll. Every retry is idempotent: it re-sends the same signed tx.
 */

const TRANSIENT = /HTTP request failed|fetch failed|timed? ?out|timeout|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|socket|network|rate limit|429|502|503|504/i;
const RATE_LIMITED = /rate limit|Status: 429|status: 429|\b429\b/i;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Monad bills the full gas LIMIT, so headroom is small and flat rather than a percentage. */
const GAS_HEADROOM = 25_000n;

export class TxError extends Error {
  constructor(
    message: string,
    readonly status = 500,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** On a transient RPC/network error back off 300 ms and retry once; HTTP 429 gets a few more tries. */
export async function withRetry<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const rateLimitBackoff = [300, 700, 1500];
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const text = `${(e as Error)?.name ?? ""} ${String(e)} ${(e as { details?: string })?.details ?? ""}`;
      const limited = RATE_LIMITED.test(text);
      const delay = limited ? rateLimitBackoff[attempt] : attempt === 0 && TRANSIENT.test(text) ? 300 : undefined;
      if (delay === undefined) throw e;
      console.warn(`[tx] ${limited ? "rate-limited" : "transient error"} during ${label}, retry ${attempt + 1} in ${delay}ms`);
      await sleep(delay);
    }
  }
}

const mon = (wei: bigint) => Number(formatEther(wei)).toFixed(3);
function outOfGas(address: string, balance: bigint, need?: bigint) {
  const needs = need ? `, this transaction needs ~${mon(need)}` : "";
  return `Operator wallet is out of testnet MON (${mon(balance)} left${needs}). Refill ${address.slice(0, 6)}…${address.slice(-4)} from the Monad faucet.`;
}

/** viem's shortMessage for a node-side -32000 hides the reason; append the node's own text. */
export function describeError(e: unknown): string {
  if (e instanceof TxError) return e.message;
  if (!(e instanceof Error)) return String(e);
  const { shortMessage, details } = e as { shortMessage?: string; details?: string };
  const head = (shortMessage ?? e.message).split("\n")[0];
  return details && !head.includes(details) ? `${head} (${details})` : head;
}

export function operator() {
  const rawPk = process.env.OPERATOR_PRIVATE_KEY;
  if (!rawPk) throw new TxError("OPERATOR_PRIVATE_KEY not configured");
  const account = privateKeyToAccount((rawPk.startsWith("0x") ? rawPk : `0x${rawPk}`) as Hex);
  const wallet = createWalletClient({ account, chain: monadTestnet, transport: http(RPC_URL) });
  return { account, wallet };
}

export type Sent = { receipt: TransactionReceipt; hash: Hex; latencyMs: number; usedSyncRpc: boolean };

/** Sign `data` (+ `value` wei) to the vault as the operator and wait for its receipt. Throws TxError with a readable message. */
export async function sendOperatorTx(data: Hex, value = 0n): Promise<Sent> {
  const { account, wallet } = operator();
  try {
    // Build + sign locally (safe to retry wholesale: nothing is broadcast yet).
    const { serializedTransaction, maxCost, balance } = await withRetry("prepare", async () => {
      const [prepared, balance] = await Promise.all([
        wallet.prepareTransactionRequest({ account, to: CONTRACT_ADDRESS, data, value, chain: monadTestnet }),
        publicClient.getBalance({ address: account.address }),
      ]);
      const gas = prepared.gas + GAS_HEADROOM;
      const serializedTransaction = await wallet.signTransaction({ ...prepared, gas });
      const maxCost = gas * (prepared.maxFeePerGas ?? prepared.gasPrice ?? 0n) + value;
      return { serializedTransaction, maxCost, balance };
    });
    // The node rejects an underfunded tx with a bare -32000 ("Missing or invalid parameters").
    if (balance < maxCost) throw new TxError(outOfGas(account.address, balance, maxCost), 503, "OPERATOR_OUT_OF_GAS");

    const hash = keccak256(serializedTransaction);
    const t0 = Date.now();
    let receipt: TransactionReceipt;
    let usedSyncRpc = false;
    try {
      receipt = await withRetry("sync send", () => publicClient.sendRawTransactionSync({ serializedTransaction, timeout: 10_000 }));
      usedSyncRpc = true;
    } catch (syncErr) {
      console.warn("[tx] eth_sendRawTransactionSync failed, falling back:", String(syncErr).slice(0, 400));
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
    return { receipt, hash, latencyMs: Date.now() - t0, usedSyncRpc };
  } catch (e) {
    if (e instanceof TxError) throw e;
    let msg = describeError(e);
    if (/insufficient|funds|balance/i.test(msg)) {
      const bal = await publicClient.getBalance({ address: account.address }).catch(() => null);
      if (bal !== null) msg = outOfGas(account.address, bal);
    }
    throw new TxError(msg);
  }
}
