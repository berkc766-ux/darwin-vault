"use client";

import { Activity, ArrowUpRight, Dna, Loader2, Repeat, Skull, Square, TrendingDown, TrendingUp, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addressUrl, CONTRACT_ADDRESS, txUrl } from "@/lib/config";
import type { AgentView, EpochResult, EpochView, PriceView, StateView } from "@/lib/types";
import { Arena, type Shock } from "./Arena";
import { CreatureAvatar, ratings, speciesHues } from "./Creature";
import { WalletBar } from "./WalletBar";

type Mode = "live" | "crash" | "rally";
type Latency = { latencyMs: number; usedSyncRpc: boolean };

// ───────────────────────────────────────────── formatting

const pct = (bps: number, digits = 2) => `${bps > 0 ? "+" : bps < 0 ? "−" : "±"}${Math.abs(bps / 100).toFixed(digits)}%`;
const usd = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;
const tone = (n: number) => (n > 0 ? "text-pos" : n < 0 ? "text-neg" : "text-muted");
const MODE_TONE: Record<string, string> = { live: "text-ink border-line", crash: "text-neg border-neg/50", rally: "text-pos border-pos/50" };

const LAT_KEY = "darwinvault.latency.v1";
const loadLatency = (): Record<string, Latency> => {
  try {
    return JSON.parse(localStorage.getItem(LAT_KEY) || "{}");
  } catch {
    return {};
  }
};

type Batch = { running: boolean; total: number; done: number; latencies: number[]; wallMs: number; stopped: boolean };
const SHOCK_CYCLE: Mode[] = ["crash", "rally", "live", "rally", "crash", "live"];
const clampGens = (n: number) => Math.min(10, Math.max(1, Math.round(Number.isFinite(n) ? n : 5)));
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

// ───────────────────────────────────────────── root

export function Terminal({ initial }: { initial: StateView | null }) {
  const [state, setState] = useState<StateView | null>(initial);
  const [price, setPrice] = useState<PriceView | null>(null);
  const [priceAt, setPriceAt] = useState<number>(0);
  const [busy, setBusy] = useState<Mode | null>(null);
  const [result, setResult] = useState<EpochResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [latency, setLatency] = useState<Record<string, Latency>>({});
  const [now, setNow] = useState(() => Date.now());
  const [batch, setBatch] = useState<Batch | null>(null);
  const [shock, setShock] = useState<Shock | null>(null);
  const [gens, setGens] = useState(5);
  const busyRef = useRef(false);
  const stopRef = useRef(false);

  useEffect(() => setLatency(loadLatency()), []);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      if (r.ok) setState(await r.json());
    } catch {}
  }, []);

  const refreshPrice = useCallback(async () => {
    try {
      const r = await fetch("/api/price", { cache: "no-store" });
      if (r.ok) {
        setPrice(await r.json());
        setPriceAt(Date.now());
      }
    } catch {}
  }, []);

  useEffect(() => {
    refreshPrice();
    if (!initial) refresh();
    const p = setInterval(refreshPrice, 5000);
    const s = setInterval(() => !busyRef.current && refresh(), 6000);
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => [p, s, t].forEach(clearInterval);
  }, [initial, refresh, refreshPrice]);

  /** One real runEpoch tx via the API; refreshes chain state before publishing the result. */
  async function requestEpoch(mode: Mode): Promise<EpochResult> {
    setShock({ mode, at: performance.now() }); // market wave sweeps the arena as the shock is submitted
    const r = await fetch("/api/epoch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    const res = j as EpochResult;
    setLatency((prev) => {
      const next = { ...prev, [res.txHash.toLowerCase()]: { latencyMs: res.latencyMs, usedSyncRpc: res.usedSyncRpc } };
      localStorage.setItem(LAT_KEY, JSON.stringify(next));
      return next;
    });
    await refresh(); // so the new child's name is known when the result renders
    setResult(res);
    return res;
  }

  const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

  async function trigger(mode: Mode) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(mode);
    setError(null);
    setBatch(null);
    try {
      await requestEpoch(mode);
    } catch (e) {
      setError(errText(e));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  /** N sequential real epochs, cycling crash → rally → live shocks so DNA has to adapt. */
  async function runBatch() {
    if (busyRef.current) return;
    const n = clampGens(gens);
    busyRef.current = true;
    stopRef.current = false;
    setError(null);
    const lat: number[] = [];
    const wallStart = performance.now();
    setBatch({ running: true, total: n, done: 0, latencies: [], wallMs: 0, stopped: false });
    try {
      for (let i = 0; i < n && !stopRef.current; i++) {
        const mode = SHOCK_CYCLE[i % SHOCK_CYCLE.length];
        setBusy(mode);
        const res = await requestEpoch(mode);
        lat.push(res.latencyMs);
        setBatch((b) => b && { ...b, done: i + 1, latencies: [...lat], wallMs: performance.now() - wallStart });
      }
      setBatch((b) => b && { ...b, running: false, stopped: b.done < b.total, wallMs: performance.now() - wallStart });
    } catch (e) {
      setError(errText(e));
      setBatch((b) => b && { ...b, running: false, stopped: true, wallMs: performance.now() - wallStart });
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  const byId = useMemo(() => new Map((state?.agents ?? []).map((a) => [a.id, a])), [state]);
  const hues = useMemo(() => speciesHues(state?.agents ?? [], state?.epochs ?? []), [state]);
  const alive = useMemo(() => (state?.agents ?? []).filter((a) => a.alive).sort((a, b) => a.id - b.id), [state]);
  // Pool order = the contract's aliveIds slots (a newborn inherits its predecessor's slot).
  const slotKey = state?.aliveIds?.join(",") ?? alive.map((a) => a.id).join(",");
  const slots = useMemo(() => (slotKey ? slotKey.split(",").map(Number) : []), [slotKey]);
  const arenaStatus = batch?.running
    ? `AUTO-EVOLVING ${Math.min(batch.done + 1, batch.total)} / ${batch.total}${busy ? ` · ${busy.toUpperCase()} SHOCK` : ""} · SIGNING ON MONAD…`
    : busy
      ? `${busy.toUpperCase()} EPOCH · SIGNING runEpoch ON MONAD TESTNET…`
      : null;
  const epochsDesc = useMemo(() => [...(state?.epochs ?? [])].reverse(), [state]);
  const epoch = state?.summary.epoch ?? 0;

  // Latest finality: this session's last result, else the newest epoch we have a timing for.
  const lastFinality =
    result?.latencyMs ??
    epochsDesc.map((e) => (e.txHash ? latency[e.txHash.toLowerCase()]?.latencyMs : undefined)).find((x) => x !== undefined);

  return (
    <div className="flex min-h-screen flex-col lg:h-screen lg:overflow-hidden">
      {/* ───────────── status bar */}
      <header className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-b border-line bg-panel px-5 py-2.5">
        <div className="flex items-baseline gap-3">
          <div className="flex items-center gap-2">
            <Dna className="h-4 w-4 text-pos" strokeWidth={2.25} />
            <span className="text-[17px] font-bold tracking-[0.18em]">DARWINVAULT</span>
          </div>
          <span className="hidden text-xs text-muted xl:inline">Autonomous On-Chain Strategy Evolution · Monad Testnet</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Pill label="GEN" value={`#${state?.summary.maxGen ?? "—"}`} />
          <Pill label="EPOCH" value={`#${epoch}`} />
          <Pill label="LAST FINALITY" value={lastFinality !== undefined ? `${lastFinality} ms` : "—"} accent={lastFinality !== undefined} />
          <Pill label="VAULT TVL" value={`${state ? Number(state.summary.totalMon).toLocaleString("en-US", { maximumFractionDigits: 4 }) : "—"} MON`} />
          <a
            href={addressUrl(CONTRACT_ADDRESS)}
            target="_blank"
            rel="noreferrer"
            className="num flex h-7 items-center gap-1 border border-line px-2.5 text-[11px] text-muted transition-colors hover:border-muted hover:text-ink"
          >
            CONTRACT {short(CONTRACT_ADDRESS)} <ArrowUpRight className="h-3 w-3" />
          </a>
        </div>

        <div className="ml-auto">
          <WalletBar onDeposited={refresh} />
        </div>
      </header>

      {!state ? (
        <div className="num flex flex-1 items-center justify-center text-sm text-muted">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> reading vault state from Monad Testnet…
        </div>
      ) : (
        <main className="grid min-h-0 flex-1 grid-cols-1 gap-px bg-line lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)]">
          {/* ───────────── left: pool + lineage */}
          <section className="flex min-h-0 flex-col bg-carbon">
            <SectionHead
              icon={<Activity className="h-3.5 w-3.5" />}
              title="CREATURE ARENA"
              meta={`${alive.length} ALIVE · ${state.summary.deadCount} ELIMINATED · GEN ${state.summary.maxGen}`}
            />
            <Arena slots={slots} byId={byId} hues={hues} epoch={epoch} latest={epochsDesc[0] ?? null} shock={shock} status={arenaStatus} />
            <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-line bg-carbon p-2 md:grid-cols-4">
              {slots.map((id) => {
                const a = byId.get(id);
                return a ? <AgentCard key={a.id} agent={a} hue={hues.get(a.id) ?? 200} isNew={epoch > 0 && a.bornEpoch === epoch} epoch={epoch} /> : null;
              })}
            </div>
            <SectionHead
              icon={<Skull className="h-3.5 w-3.5" />}
              title="EVOLUTION LINEAGE · GRAVEYARD"
              meta="ELIMINATED → OFFSPRING, NEWEST FIRST"
              border
            />
            <Lineage epochs={epochsDesc} byId={byId} />
          </section>

          {/* ───────────── right: controls + audit log */}
          <section className="flex min-h-0 flex-col bg-carbon">
            <SectionHead icon={<Zap className="h-3.5 w-3.5" />} title="DEMO CONTROLS" meta="1-CLICK · SIGNED SERVER-SIDE" />
            <div className="space-y-2.5 border-b border-line bg-panel p-4">
              <PriceBlock price={price} priceAt={priceAt} now={now} lastOnChain={state.summary.lastPriceUsd} />

              <button
                onClick={() => trigger("live")}
                disabled={!!busy}
                className="num flex h-11 w-full items-center justify-center gap-2 bg-ink text-sm font-bold tracking-[0.2em] text-carbon transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {busy === "live" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Activity className="h-4 w-4" />}
                [ RUN LIVE EPOCH ]
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => trigger("crash")}
                  disabled={!!busy}
                  className="num flex h-10 items-center justify-center gap-2 border border-neg text-xs font-bold tracking-[0.12em] text-neg transition-colors hover:bg-neg/10 disabled:opacity-40"
                >
                  {busy === "crash" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <TrendingDown className="h-3.5 w-3.5" />}
                  FLASH CRASH −10%
                </button>
                <button
                  onClick={() => trigger("rally")}
                  disabled={!!busy}
                  className="num flex h-10 items-center justify-center gap-2 border border-pos text-xs font-bold tracking-[0.12em] text-pos transition-colors hover:bg-pos/10 disabled:opacity-40"
                >
                  {busy === "rally" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <TrendingUp className="h-3.5 w-3.5" />}
                  BULL RALLY +12%
                </button>
              </div>

              <div className="flex h-9 items-stretch gap-2">
                <div className="num flex items-center border border-line pl-2.5 text-[10px] tracking-wider text-muted">
                  AUTO-EVOLVE
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={gens}
                    disabled={!!busy}
                    onChange={(e) => setGens(clampGens(e.target.valueAsNumber))}
                    aria-label="Generations to evolve"
                    className="num ml-2 h-full w-11 border-l border-line bg-carbon text-center text-sm font-bold text-ink outline-none focus:bg-raise disabled:opacity-50"
                  />
                </div>
                {batch?.running ? (
                  <button
                    onClick={() => (stopRef.current = true)}
                    className="num flex flex-1 items-center justify-center gap-2 border border-neg bg-neg/10 text-xs font-bold tracking-[0.16em] text-neg transition-colors hover:bg-neg/20"
                  >
                    <Square className="h-3 w-3 fill-current" /> [ STOP ]
                  </button>
                ) : (
                  <button
                    onClick={runBatch}
                    disabled={!!busy}
                    className="num flex flex-1 items-center justify-center gap-2 border border-ink text-xs font-bold tracking-[0.16em] text-ink transition-colors hover:bg-ink/10 disabled:opacity-40"
                  >
                    <Repeat className="h-3.5 w-3.5" /> [ RUN {clampGens(gens)} GENS ]
                  </button>
                )}
              </div>

              <Feedback busy={busy} result={result} error={error} byId={byId} batch={batch} />
            </div>

            <SectionHead icon={<Activity className="h-3.5 w-3.5" />} title="ON-CHAIN AUDIT LOG" meta={`${state.epochs.length} EPOCHS`} />
            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
              {epochsDesc.length === 0 && <div className="num p-4 text-xs text-muted">No epochs yet. Run one above.</div>}
              {epochsDesc.map((e) => (
                <AuditRow key={e.epochId} e={e} byId={byId} lat={e.txHash ? latency[e.txHash.toLowerCase()] : undefined} fresh={e.epochId === result?.epoch} />
              ))}
            </div>
            <footer className="shrink-0 border-t border-line px-4 py-2 text-[10.5px] leading-snug text-dim">
              Live price feed + real on-chain DNA evolution &amp; vault weighting on Monad Testnet. Next milestone: automated
              PuddleSwap liquidity routing.
            </footer>
          </section>
        </main>
      )}
    </div>
  );
}

// ───────────────────────────────────────────── pieces

function Pill({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="num flex h-7 items-center gap-2 border border-line px-2.5 text-[11px]">
      <span className="text-muted">{label}</span>
      <span className={accent ? "font-bold text-pos" : "font-bold text-ink"}>{value}</span>
    </div>
  );
}

function SectionHead({ icon, title, meta, border }: { icon: React.ReactNode; title: string; meta?: string; border?: boolean }) {
  return (
    <div className={`flex h-8 shrink-0 items-center gap-2 border-b border-line px-4 ${border ? "border-t" : ""}`}>
      <span className="text-muted">{icon}</span>
      <span className="text-[11px] font-semibold tracking-[0.16em]">{title}</span>
      {meta && <span className="num ml-auto truncate text-[10px] tracking-wider text-dim">{meta}</span>}
    </div>
  );
}

function Badge({ children, tone: t = "line" }: { children: React.ReactNode; tone?: "line" | "pos" | "neg" }) {
  const cls = t === "pos" ? "border-pos bg-pos/10 text-pos" : t === "neg" ? "border-neg/70 bg-neg/10 text-neg" : "border-line text-muted";
  return <span className={`num shrink-0 border px-1 text-[9.5px] leading-4 font-bold whitespace-nowrap ${cls}`}>{children}</span>;
}

function AgentCard({ agent: a, hue, isNew, epoch }: { agent: AgentView; hue: number; isNew: boolean; epoch: number }) {
  const r = ratings(a);
  const status = isNew ? "NEWBORN" : a.parentA === 0 ? "GENESIS" : `SURVIVED ${epoch - a.bornEpoch}`;
  const accent = `hsl(${hue} 70% 72%)`;
  return (
    <div
      className={`relative flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden rounded-md border bg-panel px-3 pt-2.5 pb-2 ${isNew ? "spawn-flash" : ""}`}
      style={{ borderColor: isNew ? undefined : `hsl(${hue} 45% 40% / 0.55)`, backgroundImage: `linear-gradient(180deg, hsl(${hue} 60% 50% / 0.16), transparent 58%)` }}
    >
      {/* header: avatar · name · gen · status */}
      <div className="flex min-w-0 items-center gap-2">
        <div className="rounded-full" style={{ background: `hsl(${hue} 50% 30% / 0.35)` }}>
          <CreatureAvatar agent={a} hue={hue} size={42} newborn={isNew} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="num truncate text-[13.5px] leading-tight font-bold" style={{ color: accent }} title={`Agent #${a.id}`}>
            {a.name}
          </div>
          <div className="mt-1 flex items-center gap-1">
            <span className="num rounded-sm bg-ink/10 px-1.5 text-[9.5px] leading-4 font-bold text-ink">GEN {a.generation}</span>
            <span
              className={`num rounded-sm px-1.5 text-[9.5px] leading-4 font-bold whitespace-nowrap ${isNew ? "bg-pos/15 text-pos" : "bg-ink/5 text-muted"}`}
              title={isNew ? `Born in epoch ${a.bornEpoch}` : `Alive for ${epoch - a.bornEpoch} rounds`}
            >
              {isNew ? "✦ " : ""}
              {status}
            </span>
          </div>
        </div>
      </div>

      {/* headline pills */}
      <div className="grid grid-cols-2 gap-1.5">
        <Pillar label="VAULT" value={`${(a.weight / 100).toFixed(1)}%`} title={`Vault allocation: ${a.weight} of 10000 bps`} />
        <Pillar
          label="LAST"
          value={pct(a.lastEpochPnlBps, 1)}
          cls={tone(a.lastEpochPnlBps)}
          title={`Last round: ${a.lastEpochPnlBps} bps · all-time: ${pct(a.cumulativePnlBps)}`}
        />
      </div>

      {/* 1–99 stat bars */}
      <div className="space-y-1">
        <StatBar label="AGGRESSION" value={r.aggression} color="#ff9466" title={`Risk exposure ${(a.riskBps / 100).toFixed(1)}%`} />
        <StatBar
          label="PACE"
          value={r.pace}
          color="#5ec8ff"
          title={`Momentum ${a.momentumBias > 0 ? "+" : ""}${a.momentumBias} (${a.momentumBias >= 0 ? "trend follower" : "contrarian"})`}
        />
        <StatBar label="SHIELD" value={r.shield} color="#b79cff" title={`Stop-loss caps a round's loss at ${(a.stopLossBps / 100).toFixed(1)}%`} />
      </div>

      <div className="num truncate text-[10.5px] text-muted">
        {a.parentA === 0 ? "Genesis · founding creature" : `Parents: #${a.parentA} × #${a.parentB}`}
      </div>
    </div>
  );
}

function Pillar({ label, value, cls = "text-ink", title }: { label: string; value: string; cls?: string; title?: string }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-1 rounded-sm bg-carbon/60 px-2 py-1" title={title}>
      <span className="num text-[9.5px] font-bold tracking-wider text-dim">{label}</span>
      <span className={`num truncate text-[15px] leading-tight font-bold ${cls}`}>{value}</span>
    </div>
  );
}

function StatBar({ label, value, color, title }: { label: string; value: number; color: string; title: string }) {
  return (
    <div className="num grid grid-cols-[74px_1fr_22px] items-center gap-1.5 text-[10px]" title={title}>
      <span className="font-bold tracking-wide text-muted">{label}</span>
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${value}%`, background: color }} />
      </div>
      <span className="text-right text-[11px] font-bold text-ink">{value}</span>
    </div>
  );
}

function Lineage({ epochs, byId }: { epochs: EpochView[]; byId: Map<number, AgentView> }) {
  return (
    <div className="scroll-thin flex h-[142px] shrink-0 gap-px overflow-x-auto bg-line">
      {epochs.length === 0 && <div className="num flex-1 bg-carbon p-4 text-xs text-muted">Genesis pool. No eliminations yet.</div>}
      {epochs.map((e) => {
        const dead = byId.get(e.eliminatedAgentId);
        const child = byId.get(e.spawnedAgentId);
        return (
          <div key={e.epochId} className="flex w-[212px] shrink-0 flex-col gap-1 bg-carbon px-3 py-2">
            <div className="num flex items-center gap-2 text-[10px]">
              <span className="font-bold text-ink">E#{e.epochId}</span>
              <span className={`border px-1 uppercase ${MODE_TONE[e.triggerType] ?? MODE_TONE.live}`}>{e.triggerType}</span>
              <span className={`ml-auto ${tone(e.priceDeltaBps)}`}>Δ {pct(e.priceDeltaBps)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Badge tone="neg">✕ ELIMINATED</Badge>
              <span className="num text-[10px] text-neg">{dead ? pct(dead.lastEpochPnlBps, 1) : "—"}</span>
            </div>
            <div className="num truncate text-[12.5px] font-bold text-neg/90 line-through decoration-1">{dead?.name}</div>
            <div className="flex items-center gap-1.5">
              <Badge tone="pos">✚ REPLACED BY</Badge>
              <span className="num text-[10px] text-muted">GEN {child?.generation}</span>
              {child && !child.alive ? <span className="num text-[10px] text-neg">†E#{child.eliminatedEpoch}</span> : null}
            </div>
            <div className="num truncate text-[12.5px] font-bold text-pos">
              {child?.name} <span className="text-[10px] font-normal text-muted">← #{child?.parentA} × #{child?.parentB}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PriceBlock({ price, priceAt, now, lastOnChain }: { price: PriceView | null; priceAt: number; now: number; lastOnChain: number }) {
  const spreadBps = price ? Math.trunc(((price.priceUsd - lastOnChain) / lastOnChain) * 10000) : null;
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <div className="num text-[10px] tracking-wider text-muted">
          ETH/USD · LIVE {price ? `· ${price.source.toUpperCase()}` : ""}
          {priceAt ? ` · ${Math.max(0, Math.round((now - priceAt) / 1000))}s AGO` : ""}
        </div>
        <div className="num text-[28px] leading-tight font-bold">{price ? `$${usd(price.priceUsd)}` : "—"}</div>
      </div>
      <div className="num text-right text-[10px] leading-relaxed text-muted">
        <div>
          ON-CHAIN LAST <span className="text-ink">${usd(lastOnChain)}</span>
        </div>
        <div>
          NEXT LIVE Δ{" "}
          <span className={spreadBps === null ? "" : tone(spreadBps)}>{spreadBps === null ? "—" : pct(spreadBps)}</span>
        </div>
      </div>
    </div>
  );
}

/** Plain-language outcome: "Epoch #12 (312 ms): Killed X → Spawned Y". */
function EpochSentence({ r, byId }: { r: EpochResult; byId: Map<number, AgentView> }) {
  return (
    <div className="truncate text-[11.5px] leading-5 text-ink">
      Epoch #{r.epoch} <span className="text-pos">({r.latencyMs} ms)</span>: Killed{" "}
      <span className="font-bold text-neg">{byId.get(r.eliminatedId)?.name ?? `#${r.eliminatedId}`}</span> → Spawned{" "}
      <span className="font-bold text-pos">{byId.get(r.spawnedId)?.name ?? `#${r.spawnedId}`}</span>
    </div>
  );
}

function TxLink({ r }: { r: EpochResult }) {
  return (
    <a href={r.explorerUrl} target="_blank" rel="noreferrer" className="ml-auto flex shrink-0 items-center gap-0.5 text-[11px] text-muted hover:text-ink">
      {short(r.txHash)} <ArrowUpRight className="h-3 w-3" />
    </a>
  );
}

function Feedback({
  busy,
  result,
  error,
  byId,
  batch,
}: {
  busy: Mode | null;
  result: EpochResult | null;
  error: string | null;
  byId: Map<number, AgentView>;
  batch: Batch | null;
}) {
  const box = "num flex h-[78px] flex-col justify-center gap-1 border px-3 text-xs";

  if (batch?.running) {
    const total = sum(batch.latencies);
    const avg = batch.done ? Math.round(total / batch.done) : 0;
    return (
      <div className={`${box} border-ink/60`}>
        <div className="flex items-center gap-2 text-[11px] font-bold tracking-wider">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-pos" />
          <span className="truncate">
            AUTO-EVOLVING {Math.min(batch.done + 1, batch.total)} / {batch.total}
            <span className="font-normal text-muted">
              {" "}· AVG {batch.done ? `${avg} ms` : "—"}/GEN · TOTAL {(total / 1000).toFixed(2)}s
            </span>
          </span>
          {busy && <span className={`ml-auto shrink-0 border px-1 text-[9.5px] uppercase ${MODE_TONE[busy]}`}>{busy}</span>}
        </div>
        <div className="h-1 w-full bg-line">
          <div className="h-full bg-pos transition-[width] duration-300" style={{ width: `${(batch.done / batch.total) * 100}%` }} />
        </div>
        {result && batch.done > 0 ? <EpochSentence r={result} byId={byId} /> : <div className="text-[11px] leading-5 text-muted">signing generation 1 → eth_sendRawTransactionSync…</div>}
      </div>
    );
  }
  if (error)
    return (
      <div className={`${box} border-neg/60 text-neg`}>
        {batch?.stopped && (
          <div className="text-[11px] font-bold">
            AUTO-EVOLVE HALTED AT {batch.done} / {batch.total}
          </div>
        )}
        <div className="line-clamp-2 break-all">✕ {error.slice(0, 180)}</div>
      </div>
    );
  if (busy)
    return (
      <div className={`${box} border-line text-muted`}>
        <div className="flex items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> signing runEpoch(&quot;{busy}&quot;) → eth_sendRawTransactionSync…
        </div>
      </div>
    );
  if (batch && batch.done > 0 && result) {
    const total = sum(batch.latencies);
    return (
      <div className={`${box} border-pos/60`}>
        <div className="truncate text-[12.5px] font-bold text-pos">
          {batch.stopped ? `STOPPED · ${batch.done}/${batch.total} · ` : ""}
          {batch.done} generation{batch.done === 1 ? "" : "s"} evolved on-chain in {(total / 1000).toFixed(2)}s
          <span className="font-normal text-muted"> (avg {Math.round(total / batch.done)} ms/tx)</span>
        </div>
        <EpochSentence r={result} byId={byId} />
        <div className="flex items-center gap-2 text-[10px] text-dim">
          <span className="truncate">wall clock {(batch.wallMs / 1000).toFixed(2)}s incl. state refresh · all txs on Monad Testnet</span>
          <TxLink r={result} />
        </div>
      </div>
    );
  }
  if (!result)
    return (
      <div className={`${box} border-dashed border-line text-dim`}>Awaiting trigger. Each click is a real Monad Testnet transaction.</div>
    );
  return (
    <div className={`${box} border-pos/60`}>
      <div className="flex min-w-0 items-baseline gap-2">
        <span className="text-[19px] leading-none font-bold text-pos">{result.latencyMs} ms</span>
        <span className="truncate text-[10px] text-muted">
          FINALIZED · {result.usedSyncRpc ? "eth_sendRawTransactionSync ✓" : "sendRawTransaction + receipt poll"}
        </span>
        <TxLink r={result} />
      </div>
      <EpochSentence r={result} byId={byId} />
      <div className="truncate text-[10px] text-dim">
        ${usd(result.newPriceUsd)} · {result.priceSource} · Δ {pct(result.priceDeltaBps)}
      </div>
    </div>
  );
}

function AuditRow({ e, byId, lat, fresh }: { e: EpochView; byId: Map<number, AgentView>; lat?: Latency; fresh: boolean }) {
  return (
    <div className={`num border-b border-line px-4 py-2 text-[11px] ${fresh ? "row-in" : ""}`}>
      <div className="flex items-center gap-2">
        <span className="font-bold text-ink">Epoch #{e.epochId}</span>
        <span className={`border px-1 text-[9.5px] uppercase ${MODE_TONE[e.triggerType] ?? MODE_TONE.live}`}>{e.triggerType}</span>
        <span className="text-muted">${usd(e.priceUsd)}</span>
        <span className={tone(e.priceDeltaBps)}>{pct(e.priceDeltaBps)}</span>
        <span className="ml-auto text-dim">blk {e.blockNumber}</span>
      </div>
      <div className="mt-0.5 flex items-center gap-2 text-muted">
        <span className="truncate">
          Killed <span className="text-neg">{byId.get(e.eliminatedAgentId)?.name}</span> · Spawned{" "}
          <span className="text-pos">{byId.get(e.spawnedAgentId)?.name}</span>
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {lat && (
            <span className="text-pos">
              {lat.latencyMs}ms{lat.usedSyncRpc ? " SYNC" : ""}
            </span>
          )}
          {e.txHash ? (
            <a href={txUrl(e.txHash)} target="_blank" rel="noreferrer" className="flex items-center gap-0.5 text-ink hover:underline">
              {short(e.txHash)} <ArrowUpRight className="h-3 w-3" />
            </a>
          ) : (
            <span className="text-dim">tx —</span>
          )}
        </span>
      </div>
    </div>
  );
}
