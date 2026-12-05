"use client";

import { ArrowUpRight, Loader2, Wallet } from "lucide-react";
import { useState } from "react";
import { formatEther, parseEther } from "viem";
import {
  useConnect,
  useConnection,
  useConnectors,
  useDisconnect,
  usePublicClient,
  useReadContract,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import { darwinVaultAbi } from "@/lib/abi";
import { CONTRACT_ADDRESS, monadTestnet, txUrl } from "@/lib/config";

const DEPOSIT = "0.05";

export function WalletBar({ onDeposited }: { onDeposited: () => void }) {
  const { address, chainId, isConnected } = useConnection();
  const connectors = useConnectors();
  const connect = useConnect();
  const disconnect = useDisconnect();
  const switchChain = useSwitchChain();
  const write = useWriteContract();
  const publicClient = usePublicClient({ chainId: monadTestnet.id });
  const stake = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: darwinVaultAbi,
    functionName: "userDeposits",
    args: address ? [address] : undefined,
    chainId: monadTestnet.id,
    query: { enabled: !!address },
  });

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tx, setTx] = useState<string | null>(null);

  const errMsg = (e: unknown) =>
    ((e as { shortMessage?: string }).shortMessage ?? (e instanceof Error ? e.message : String(e))).split("\n")[0];

  async function onConnect() {
    setErr(null);
    const c = connectors[0];
    if (!c) return setErr("No browser wallet detected");
    try {
      await connect.mutateAsync({ connector: c, chainId: monadTestnet.id });
    } catch (e) {
      setErr(errMsg(e));
    }
  }

  async function onDeposit() {
    setErr(null);
    setBusy(true);
    try {
      if (chainId !== monadTestnet.id) await switchChain.mutateAsync({ chainId: monadTestnet.id });
      const hash = await write.mutateAsync({
        address: CONTRACT_ADDRESS,
        abi: darwinVaultAbi,
        functionName: "deposit",
        value: parseEther(DEPOSIT),
        chainId: monadTestnet.id,
      });
      setTx(hash);
      await publicClient?.waitForTransactionReceipt({ hash });
      await stake.refetch();
      onDeposited();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  if (!isConnected || !address) {
    return (
      <div className="flex items-center gap-3">
        {err && <span className="num max-w-56 truncate text-[11px] text-neg">{err}</span>}
        <button
          onClick={onConnect}
          className="num flex h-8 items-center gap-2 border border-line bg-panel px-3 text-xs font-medium tracking-wider text-ink transition-colors hover:border-muted"
        >
          <Wallet className="h-3.5 w-3.5" /> CONNECT WALLET
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      {err && <span className="num max-w-56 truncate text-[11px] text-neg" title={err}>{err}</span>}
      {tx && !err && (
        <a href={txUrl(tx)} target="_blank" rel="noreferrer" className="num flex items-center gap-0.5 text-[11px] text-pos hover:underline">
          deposit {tx.slice(0, 6)}…{tx.slice(-4)} <ArrowUpRight className="h-3 w-3" />
        </a>
      )}
      <div className="num text-right text-[10px] leading-tight text-muted">
        <div>YOUR STAKE</div>
        <div className="text-xs text-ink">{stake.data !== undefined ? formatEther(stake.data) : "—"} MON</div>
      </div>
      <button
        onClick={onDeposit}
        disabled={busy}
        className="num flex h-8 items-center gap-2 border border-pos px-3 text-xs font-medium tracking-wider text-pos transition-colors hover:bg-pos/10 disabled:opacity-50"
      >
        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        DEPOSIT {DEPOSIT} MON
      </button>
      <button
        onClick={() => disconnect.mutate({})}
        title="Disconnect"
        className="num h-8 border border-line bg-panel px-3 text-xs text-muted transition-colors hover:text-ink"
      >
        {address.slice(0, 6)}…{address.slice(-4)}
      </button>
    </div>
  );
}
