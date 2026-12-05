"use client";

import { ArrowUpRight, CheckCircle2, Lock, LockOpen, Dna, FastForward, Fuel, LineChart, Loader2, Minus, Network, Plus, RotateCcw, Square, Sun, TreePalm, TrendingDown, TrendingUp } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addressUrl, CONTRACT_ADDRESS, ROUND_COOLDOWN_S, txUrl } from "@/lib/config";
import { replaySeason } from "@/lib/evolution";
import { nick, nickOf } from "@/lib/names";
import { armorFee, epochPnl, seasonEpochs } from "@/lib/rounds";
import type { AgentView, EpochResult, EpochView, OperatorView, PriceView, RandomnessView, SeasonResult, StateView } from "@/lib/types";
import { CreatureAvatar, ratings, speciesHues } from "./Creature";
import { Evolution } from "./Evolution";
import { FamilyTree } from "./FamilyTree";
import { Island, type Mode } from "./Island";
import { WalletBar } from "./WalletBar";

type Latency = { latencyMs: number; usedSyncRpc: boolean };

// ───────────────────────────────────────────── formatting

const pct = (bps: number, digits = 1) => `${bps > 0 ? "+" : bps < 0 ? "−" : "±"}${Math.abs(bps / 100).toFixed(digits)}%`;
const usd = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;
const tone = (n: number) => (n > 0 ? "text-pos" : n < 0 ? "text-neg" : "text-muted");
const MODE_ICON: Record<string, string> = { crash: "⛈", rally: "☀️", live: "🌤" };

const LAT_KEY = "darwinvault.latency.v1";
const ADMIN_KEY = "darwinvault.admin.v1";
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
  const [busy, setBusy] = useState<Mode | null>(null);
  const [result, setResult] = useState<EpochResult | null>(null);
  const [seasonResult, setSeasonResult] = useState<SeasonResult | null>(null);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latency, setLatency] = useState<Record<string, Latency>>({});
  const [batch, setBatch] = useState<Batch | null>(null);
  const [gens, setGens] = useState(5);
  const [tab, setTab] = useState<"island" | "tree" | "charts">("island");
  const busyRef = useRef(false);
  const stopRef = useRef(false);

  useEffect(() => setLatency(loadLatency()), []);

  // Admin: the password unlocks unlimited rounds and new seasons. Visitors share one round per cooldown.
  const [adminKey, setAdminKey] = useState<string | null>(null);
  const [nowS, setNowS] = useState(0);
  useEffect(() => {
    setAdminKey(localStorage.getItem(ADMIN_KEY));
    const tick = () => setNowS(Date.now() / 1000);
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  const authHeaders = (): Record<string, string> => (adminKey ? { "x-admin-key": adminKey } : {});

  async function toggleAdmin() {
    if (adminKey) {
      localStorage.removeItem(ADMIN_KEY);
      setAdminKey(null);
      return;
    }
    const key = window.prompt("Admin password");
    if (!key) return;
    const r = await fetch("/api/admin", { method: "POST", headers: { "x-admin-key": key } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setError(j.error || `HTTP ${r.status}`);
      return;
    }
    localStorage.setItem(ADMIN_KEY, key);
    setAdminKey(key);
    setError(null);
  }

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      if (r.ok) setState(await r.json());
    } catch {}
  }, []);

  const refreshPrice = useCallback(async () => {
    try {
      const r = await fetch("/api/price", { cache: "no-store" });
      if (r.ok) setPrice(await r.json());
    } catch {}
  }, []);

  useEffect(() => {
    refreshPrice();
    if (!initial) refresh();
    const p = setInterval(refreshPrice, 5000);
    const s = setInterval(() => !busyRef.current && refresh(), 6000);
    return () => [p, s].forEach(clearInterval);
  }, [initial, refresh, refreshPrice]);

  /** One real runEpoch tx via the API; refreshes chain state before publishing the result. */
  async function requestEpoch(mode: Mode): Promise<EpochResult> {
    const r = await fetch("/api/epoch", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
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
    await refresh(); // the island needs the new round's data to act it out
    setResult(res);
    return res;
  }

  const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

  /** Start a new season on-chain: retire the pool, bring back the 4 founders. */
  async function newSeason() {
    if (busyRef.current) return;
    if (!window.confirm("Start a new season? The 4 current creatures retire and the 4 original founders come back. History stays on-chain.")) return;
    busyRef.current = true;
    setResetting(true);
    setError(null);
    setBatch(null);
    try {
      const r = await fetch("/api/season", { method: "POST", headers: authHeaders() });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      await refresh();
      setResult(null);
      setSeasonResult(j as SeasonResult);
    } catch (e) {
      setError(errText(e));
    } finally {
      busyRef.current = false;
      setResetting(false);
    }
  }

  async function trigger(mode: Mode) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(mode);
    setError(null);
    setBatch(null);
    setSeasonResult(null);
    try {
      await requestEpoch(mode);
    } catch (e) {
      setError(errText(e));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  /** N sequential real rounds, cycling crash → boom → live so the DNA has to adapt. */
  async function runBatch() {
    if (busyRef.current) return;
    const n = clampGens(gens);
    busyRef.current = true;
    stopRef.current = false;
    setError(null);
    setSeasonResult(null);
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
  const aliveIds = useMemo(() => state?.aliveIds ?? [], [state]);
  const epochs = useMemo(() => state?.epochs ?? [], [state]);
  const season = state?.summary.season ?? 1;
  const seasonStart = state?.summary.seasonStartEpoch ?? 0;
  const roundsThisSeason = useMemo(() => seasonEpochs(epochs, seasonStart), [epochs, seasonStart]);
  const locked = !!busy || resetting;
  const isAdmin = !!adminKey;
  const lastRoundAt = state?.epochs.at(-1)?.timestamp ?? 0;
  const wait = isAdmin || !nowS ? 0 : Math.max(0, Math.ceil(lastRoundAt + ROUND_COOLDOWN_S - nowS));
  const marketLocked = locked || wait > 0;
  // Round numbers restart every season: round = epochId − (epoch the season started at).
  const seasonStarts = useMemo(() => {
    const m = new Map<number, number>();
    for (const e of epochs) m.set(e.season, Math.min(m.get(e.season) ?? Infinity, e.epochId - 1));
    m.set(season, seasonStart);
    return m;
  }, [epochs, season, seasonStart]);
  const epochsDesc = useMemo(() => [...epochs].reverse(), [epochs]);
  const replay = useMemo(() => (state ? replaySeason(season, state.agents, epochs, byId, aliveIds) : null), [state, season, epochs, byId, aliveIds]);
  const epoch = state?.summary.epoch ?? 0;

  const lastFinality =
    result?.latencyMs ??
    epochsDesc.map((e) => (e.txHash ? latency[e.txHash.toLowerCase()]?.latencyMs : undefined)).find((x) => x !== undefined);

  return (
    <div className="flex min-h-screen flex-col lg:h-screen lg:overflow-hidden">
      {/* ───────────── header */}
      <header className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-line bg-panel px-5 py-2.5">
        <div className="flex items-center gap-3">
          <Dna className="h-5 w-5 text-pos" strokeWidth={2.25} />
          <div>
            <div className="text-[18px] leading-none font-bold tracking-[0.12em]">DARWINVAULT</div>
            <div className="mt-1 text-[12px] leading-none text-muted">Little trading creatures that evolve, live on the Monad blockchain</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Pill label="Season" value={`${season}`} />
          <Pill label="Round" value={`${epoch - seasonStart}`} />
          <Pill label="Generation" value={`${state?.summary.maxGen ?? "—"}`} />
          <Pill label="Last confirm" value={lastFinality !== undefined ? `${lastFinality} ms` : "—"} accent={lastFinality !== undefined} />
          {state?.operator && <GasPill op={state.operator} />}
          {state && <DicePill r={state.randomness} />}
          <a
            href={addressUrl(CONTRACT_ADDRESS)}
            target="_blank"
            rel="noreferrer"
            className="flex h-7 items-center gap-1 rounded-full border border-line px-3 text-[11.5px] text-muted transition-colors hover:border-muted hover:text-ink"
          >
            Smart contract <span className="num">{short(CONTRACT_ADDRESS)}</span> <ArrowUpRight className="h-3 w-3" />
          </a>
        </div>

        <div className="ml-auto">
          <WalletBar onDeposited={refresh} />
        </div>
      </header>

      {!state ? (
        <div className="flex flex-1 items-center justify-center text-sm text-muted">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Reading the island from Monad Testnet…
        </div>
      ) : (
        <main className="grid min-h-0 flex-1 grid-cols-1 gap-px bg-line lg:grid-cols-[minmax(0,1fr)_400px]">
          {/* ───────────── left: the island + the four creatures */}
          <section className="flex min-h-[560px] flex-col bg-carbon lg:min-h-0">
            <div className="flex h-9 shrink-0 items-center gap-1 border-b border-line bg-panel px-2" role="tablist">
              <Tab on={tab === "island"} onClick={() => setTab("island")} icon={<TreePalm className="h-3.5 w-3.5" />} label="Island" />
              <Tab on={tab === "tree"} onClick={() => setTab("tree")} icon={<Network className="h-3.5 w-3.5" />} label="Family tree" />
              <Tab on={tab === "charts"} onClick={() => setTab("charts")} icon={<LineChart className="h-3.5 w-3.5" />} label="Did evolution work?" />
              {tab !== "island" && busy && (
                <span className="ml-auto flex items-center gap-1.5 pr-2 text-[11.5px] text-muted">
                  <Loader2 className="h-3 w-3 animate-spin" /> a round is running · see it on the Island tab
                </span>
              )}
            </div>
            {tab === "tree" && <FamilyTree replay={replay} byId={byId} hues={hues} season={season} />}
            {tab === "charts" && <Evolution replay={replay} season={season} />}
            {/* the island stays mounted (only hidden) so a round keeps playing while another tab is open */}
            <div className={tab === "island" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <Island
              epochs={roundsThisSeason}
              aliveIds={aliveIds}
              byId={byId}
              hues={hues}
              pending={busy}
              fast={!!batch?.running}
              season={season}
              seasonStart={seasonStart}
              newcomerEvery={state.summary.newcomerEvery}
              />
            </div>
            <div className={`grid shrink-0 grid-cols-2 gap-2 border-t border-line bg-carbon p-2 md:grid-cols-4 ${tab === "island" ? "" : "hidden"}`}>
              {aliveIds.map((id) => {
                const a = byId.get(id);
                return a ? <CreatureCard key={a.id} agent={a} byId={byId} hue={hues.get(a.id) ?? 200} isNew={a.origin !== 0 && epoch > 0 && a.bornEpoch === epoch} epoch={epoch} /> : null;
              })}
            </div>
          </section>

          {/* ───────────── right: play + proof + history */}
          <section className="flex min-h-0 flex-col bg-carbon">
            <div className="space-y-3 border-b border-line bg-panel p-4">
              <div className="flex items-baseline justify-between">
                <h2 className="text-[15px] font-bold">What should the market do next?</h2>
                <span className="num text-[11.5px] text-muted" title={price ? `Live from ${price.source}` : undefined}>
                  ETH {price ? `$${usd(price.priceUsd)}` : "—"}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <MarketButton
                  onClick={() => trigger("crash")}
                  disabled={marketLocked}
                  loading={busy === "crash"}
                  icon={<TrendingDown className="h-5 w-5" />}
                  title="Crash it"
                  sub={wait ? `next round in ${wait}s` : "ETH −10%"}
                  cls="border-neg/70 text-neg hover:bg-neg/10"
                />
                <MarketButton
                  onClick={() => trigger("live")}
                  disabled={marketLocked}
                  loading={busy === "live"}
                  icon={<Sun className="h-5 w-5" />}
                  title="Real price"
                  sub={wait ? `next round in ${wait}s` : "live ETH move"}
                  cls="border-ink/60 text-ink hover:bg-ink/10"
                />
                <MarketButton
                  onClick={() => trigger("rally")}
                  disabled={marketLocked}
                  loading={busy === "rally"}
                  icon={<TrendingUp className="h-5 w-5" />}
                  title="Pump it"
                  sub={wait ? `next round in ${wait}s` : "ETH +12%"}
                  cls="border-pos/70 text-pos hover:bg-pos/10"
                />
              </div>

              <div className="flex h-10 items-stretch gap-2">
                {batch?.running ? (
                  <button
                    onClick={() => (stopRef.current = true)}
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-neg bg-neg/10 text-[13px] font-bold text-neg transition-colors hover:bg-neg/20"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" /> Stop after this round
                  </button>
                ) : (
                  <button
                    onClick={runBatch}
                    disabled={locked || !isAdmin}
                    title={isAdmin ? undefined : "Fast-forward is for the admin, so visitors can't drain the gas wallet"}
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-ink text-[13px] font-bold text-carbon transition-opacity hover:opacity-90 disabled:opacity-40"
                  >
                    <FastForward className="h-4 w-4" /> {isAdmin ? `Fast-forward ${clampGens(gens)} rounds` : "Fast-forward · admin only"}
                  </button>
                )}
                <div className="flex items-center rounded-lg border border-line">
                  <button
                    onClick={() => setGens((g) => clampGens(g - 1))}
                    disabled={locked || !isAdmin || gens <= 1}
                    aria-label="Fewer rounds"
                    className="flex h-full w-8 items-center justify-center text-muted hover:text-ink disabled:opacity-30"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={gens}
                    disabled={locked || !isAdmin}
                    onChange={(e) => setGens(clampGens(e.target.valueAsNumber))}
                    aria-label="Rounds to fast-forward"
                    className="num h-full w-8 bg-transparent text-center text-sm font-bold text-ink outline-none [appearance:textfield] disabled:opacity-50 [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <button
                    onClick={() => setGens((g) => clampGens(g + 1))}
                    disabled={locked || !isAdmin || gens >= 10}
                    aria-label="More rounds"
                    className="flex h-full w-8 items-center justify-center text-muted hover:text-ink disabled:opacity-30"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <Feedback busy={busy} result={result} error={error} batch={batch} byId={byId} seasonStart={seasonStart} resetting={resetting} seasonResult={seasonResult} />

              <div className="flex gap-2">
                <button
                  onClick={newSeason}
                  disabled={locked || !isAdmin}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-line py-1.5 text-[12px] text-muted transition-colors hover:border-muted hover:text-ink disabled:opacity-40"
                  title="Calls startNewSeason() on-chain: the current pool retires and the 4 founders return"
                >
                  {resetting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                  {isAdmin ? "New season · bring back the 4 original creatures" : "New season · admin only"}
                </button>
                <button
                  onClick={toggleAdmin}
                  disabled={locked}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] transition-colors disabled:opacity-40 ${isAdmin ? "border-pos/60 text-pos hover:bg-pos/10" : "border-line text-muted hover:border-muted hover:text-ink"}`}
                  title={isAdmin ? "Admin unlocked on this browser: no cooldown, fast-forward and new seasons. Click to lock." : `Visitors can start one round every ${ROUND_COOLDOWN_S}s. Enter the admin password for no limit.`}
                >
                  {isAdmin ? <LockOpen className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                  Admin
                </button>
              </div>
            </div>

            <div className="flex h-9 shrink-0 items-center border-b border-line px-4">
              <span className="text-[13px] font-bold">History</span>
              <span className="ml-auto text-[11px] text-dim">every round is a real transaction · newest first</span>
            </div>
            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
              {epochsDesc.length === 0 && <div className="p-4 text-sm text-muted">No rounds yet. Pick a market move above.</div>}
              {epochsDesc.map((e, i) => {
                const newer = i === 0 ? season : epochsDesc[i - 1].season;
                return (
                  <div key={e.epochId}>
                    {e.season < newer && <SeasonDivider season={newer} />}
                    <HistoryRow e={e} round={e.epochId - (seasonStarts.get(e.season) ?? 0)} byId={byId} lat={e.txHash ? latency[e.txHash.toLowerCase()] : undefined} fresh={e.epochId === result?.epoch} />
                  </div>
                );
              })}
            </div>
          </section>
        </main>
      )}
    </div>
  );
}

// ───────────────────────────────────────────── pieces

function Tab({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={`flex h-7 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-semibold transition-colors ${on ? "bg-raise text-ink" : "text-muted hover:text-ink"}`}
    >
      {icon} {label}
    </button>
  );
}

/** The operator wallet pays every round's gas: show how many rounds it can still afford. */
function GasPill({ op }: { op: OperatorView }) {
  const left = op.roundCostMon ? Math.floor(op.balanceMon / op.roundCostMon) : null;
  const cls = left === null ? "text-ink" : left < 5 ? "text-neg" : left < 15 ? "text-warn" : "text-pos";
  return (
    <a
      href={addressUrl(op.address)}
      target="_blank"
      rel="noreferrer"
      className={`flex h-7 items-center gap-1.5 rounded-full border px-3 text-[11.5px] ${left !== null && left < 5 ? "border-neg/60 bg-neg/10" : "border-line"}`}
      title={`Operator wallet ${op.address} signs every round and pays its gas.${op.roundCostMon ? ` The last round cost ${op.roundCostMon.toFixed(4)} MON.` : ""}`}
    >
      <Fuel className={`h-3.5 w-3.5 ${cls}`} />
      <span className="text-muted">Gas</span>
      <span className={`num font-bold ${cls}`}>
        {op.balanceMon.toFixed(2)} MON{left !== null && ` · ~${left} rounds`}
      </span>
    </a>
  );
}

/** Where the baby genes' randomness comes from this season. */
function DicePill({ r }: { r: RandomnessView }) {
  const on = r.entropy !== "0x0000000000000000000000000000000000000000";
  const text = !on || !r.seedSequence ? "block data" : r.seedReady ? `Pyth #${r.seedSequence}` : "Pyth: waiting…";
  const title = !on
    ? "This contract has no Pyth Entropy: genes use block randomness"
    : !r.seedSequence
      ? "No Pyth seed this season: genes use block randomness"
      : r.seedReady
        ? `This season's genes come from Pyth Entropy request #${r.seedSequence}: seed ${r.seasonSeed}. Nobody, not even the operator, could choose it.`
        : `Pyth Entropy request #${r.seedSequence} sent; the seed arrives in about a block`;
  return (
    <a href={on ? addressUrl(r.entropy) : undefined} target="_blank" rel="noreferrer" title={title} className="flex h-7 items-center gap-1.5 rounded-full border border-line px-3 text-[11.5px]">
      <span>🎲</span>
      <span className="text-muted">Dice</span>
      <span className={`num font-bold ${r.seedReady ? "text-pos" : "text-ink"}`}>{text}</span>
    </a>
  );
}

function Pill({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex h-7 items-center gap-1.5 rounded-full border border-line px-3 text-[11.5px]">
      <span className="text-muted">{label}</span>
      <span className={`num font-bold ${accent ? "text-pos" : "text-ink"}`}>{value}</span>
    </div>
  );
}

function MarketButton({
  onClick,
  disabled,
  loading,
  icon,
  title,
  sub,
  cls,
}: {
  onClick: () => void;
  disabled: boolean;
  loading: boolean;
  icon: React.ReactNode;
  title: string;
  sub: string;
  cls: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex h-[74px] flex-col items-center justify-center gap-0.5 rounded-lg border transition-colors disabled:opacity-40 ${cls}`}
    >
      {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : icon}
      <span className="text-[14px] font-bold">{title}</span>
      <span className="num text-[10.5px] opacity-75">{sub}</span>
    </button>
  );
}

function CreatureCard({ agent: a, byId, hue, isNew, epoch }: { agent: AgentView; byId: Map<number, AgentView>; hue: number; isNew: boolean; epoch: number }) {
  const r = ratings(a);
  const age = epoch - a.bornEpoch;
  const tag = isNew ? (a.origin === 2 ? "✦ NEWCOMER" : "✦ NEWBORN") : a.origin === 0 ? "ORIGINAL" : `${age} ROUND${age === 1 ? "" : "S"} OLD`;
  return (
    <div
      className={`relative flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden rounded-lg border px-3 pt-2.5 pb-2 ${isNew ? "spawn-flash" : ""}`}
      style={{
        borderColor: isNew ? undefined : `hsl(${hue} 45% 40% / 0.55)`,
        backgroundImage: `linear-gradient(180deg, hsl(${hue} 60% 50% / 0.18), hsl(${hue} 30% 12% / 0.2) 70%)`,
      }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <div className="rounded-full" style={{ background: `hsl(${hue} 50% 30% / 0.35)` }}>
          <CreatureAvatar agent={a} hue={hue} size={40} newborn={isNew} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <span className="truncate text-[16px] leading-tight font-bold" style={{ color: `hsl(${hue} 70% 74%)` }}>
              {nickOf(a)}
            </span>
            <span className={`ml-auto shrink-0 rounded-full px-1.5 text-[9.5px] leading-4 font-bold ${isNew ? "bg-pos/15 text-pos" : "bg-ink/8 text-muted"}`}>{tag}</span>
          </div>
          <div className="num truncate text-[10px] text-dim" title="On-chain name · generation">
            {a.name} · gen {a.generation}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <div className="rounded-md bg-carbon/55 px-2 py-1" title={`${a.weight} of 10000 vault shares`}>
          <div className="text-[10px] text-muted">Owns of vault</div>
          <div className="num text-[16px] leading-tight font-bold">{(a.weight / 100).toFixed(1)}%</div>
        </div>
        <div className="rounded-md bg-carbon/55 px-2 py-1" title={`All-time: ${pct(a.cumulativePnlBps, 2)}`}>
          <div className="text-[10px] text-muted">Last round</div>
          <div className={`num text-[16px] leading-tight font-bold ${tone(a.lastEpochPnlBps)}`}>{pct(a.lastEpochPnlBps)}</div>
        </div>
      </div>

      <div className="space-y-1">
        <StatBar label="Risk" value={r.aggression} color="#e76624" title={`Bets ${(a.riskBps / 100).toFixed(1)}% of its money each round`} />
        <StatBar
          label="Speed"
          value={r.pace}
          color="#338ced"
          title={a.momentumBias >= 0 ? `Follows the trend (${a.momentumBias})` : `Bets against the trend (${a.momentumBias})`}
        />
        <StatBar
          label="Armor"
          value={r.shield}
          color="#00a888"
          title={`Never loses more than ${(a.stopLossBps / 100).toFixed(1)}% in a round · this insurance costs ${(armorFee(a.stopLossBps) / 100).toFixed(2)}% every round`}
        />
      </div>

      <div className="truncate text-[11px] text-muted">
        {a.origin === 0 ? "One of the 4 original creatures" : a.origin === 2 ? "Newcomer from off the island · random genes" : `Child of ${nick(a.parentA, byId)} & ${nick(a.parentB, byId)}`}
      </div>
    </div>
  );
}

function StatBar({ label, value, color, title }: { label: string; value: number; color: string; title: string }) {
  return (
    <div className="grid grid-cols-[44px_1fr_20px] items-center gap-1.5 text-[11px]" title={title}>
      <span className="font-semibold text-muted">{label}</span>
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${value}%`, background: color }} />
      </div>
      <span className="num text-right font-bold text-ink">{value}</span>
    </div>
  );
}

function TxLink({ hash, label = "View proof" }: { hash: string; label?: string }) {
  return (
    <a href={txUrl(hash)} target="_blank" rel="noreferrer" className="ml-auto flex shrink-0 items-center gap-0.5 text-[11.5px] text-muted hover:text-ink">
      {label} <ArrowUpRight className="h-3 w-3" />
    </a>
  );
}

function Feedback({
  busy,
  result,
  error,
  batch,
  byId,
  resetting,
  seasonResult,
  seasonStart,
}: {
  busy: Mode | null;
  result: EpochResult | null;
  error: string | null;
  batch: Batch | null;
  byId: Map<number, AgentView>;
  resetting: boolean;
  seasonResult: SeasonResult | null;
  seasonStart: number;
}) {
  const box = "flex h-[64px] flex-col justify-center gap-1 rounded-lg border px-3 text-[12.5px]";

  if (resetting)
    return (
      <div className={`${box} border-line text-muted`}>
        <div className="flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Starting a new season on Monad…
        </div>
      </div>
    );

  if (batch?.running) {
    return (
      <div className={`${box} border-ink/40`}>
        <div className="flex items-center gap-2 font-semibold">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-pos" />
          Fast-forwarding: round {Math.min(batch.done + 1, batch.total)} of {batch.total}
          {batch.done > 0 && <span className="num ml-auto text-[11px] font-normal text-muted">avg {Math.round(sum(batch.latencies) / batch.done)} ms each</span>}
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-pos transition-[width] duration-300" style={{ width: `${(batch.done / batch.total) * 100}%` }} />
        </div>
      </div>
    );
  }
  if (error)
    return (
      <div className={`${box} border-neg/60 text-neg`}>
        {batch?.stopped && (
          <div className="font-bold">
            Stopped after {batch.done} of {batch.total} rounds
          </div>
        )}
        <div className="line-clamp-2 text-[12px]">✕ {error.slice(0, 200)}</div>
      </div>
    );
  if (busy)
    return (
      <div className={`${box} border-line text-muted`}>
        <div className="flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Signing the round and sending it to Monad…
        </div>
      </div>
    );
  if (batch && batch.done > 0 && result) {
    const total = sum(batch.latencies);
    return (
      <div className={`${box} border-pos/50`}>
        <div className="flex items-center gap-2 font-semibold text-pos">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {batch.stopped ? "Stopped. " : ""}
          {batch.done} round{batch.done === 1 ? "" : "s"} confirmed on-chain in {(total / 1000).toFixed(2)}s
        </div>
        <div className="flex items-center gap-2 text-[11.5px] text-muted">
          <span className="num">avg {Math.round(total / batch.done)} ms per transaction</span>
          <TxLink hash={result.txHash} label="Last transaction" />
        </div>
      </div>
    );
  }
  if (seasonResult && !error)
    return (
      <div className={`${box} border-pos/50`}>
        <div className="flex items-center gap-2 font-semibold text-pos">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Season {seasonResult.season} started on Monad in <span className="num">{seasonResult.latencyMs} ms</span>
        </div>
        <div className="flex items-center gap-2 text-[11.5px] text-muted">
          <span className="truncate">
            The 4 original creatures are back{seasonResult.seedSequence ? ` · 🎲 Pyth dice #${seasonResult.seedSequence} requested` : ""}
          </span>
          <TxLink hash={seasonResult.txHash} />
        </div>
      </div>
    );
  if (!result)
    return (
      <div className={`${box} border-dashed border-line text-muted`}>
        Each button writes one real round to the Monad Testnet blockchain. Watch the island act it out.
      </div>
    );
  return (
    <div className={`${box} border-pos/50`}>
      <div className="flex items-center gap-2 font-semibold text-pos">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        Round {result.epoch - seasonStart} confirmed on Monad in <span className="num">{result.latencyMs} ms</span>
      </div>
      <div className="flex items-center gap-2 text-[11.5px] text-muted">
        <span className="truncate">
          {nick(result.eliminatedId, byId)} left · {nick(result.spawnedId, byId)} {byId.get(result.spawnedId)?.origin === 2 ? "flew in" : "was born"}
        </span>
        <TxLink hash={result.txHash} />
      </div>
    </div>
  );
}

function HistoryRow({ e, round, byId, lat, fresh }: { e: EpochView; round: number; byId: Map<number, AgentView>; lat?: Latency; fresh: boolean }) {
  const dead = byId.get(e.eliminatedAgentId);
  const child = byId.get(e.spawnedAgentId);
  const deadPnl = dead ? epochPnl(dead, e.priceDeltaBps) : 0;
  return (
    <div className={`border-b border-line px-4 py-2 ${fresh ? "row-in" : ""}`}>
      <div className="flex items-center gap-2 text-[12px]">
        <span className="font-bold text-ink" title={`Global epoch #${e.epochId}`}>
          Round {round}
        </span>
        <span>{MODE_ICON[e.triggerType] ?? "🌤"}</span>
        <span className={`num ${tone(e.priceDeltaBps)}`}>ETH {pct(e.priceDeltaBps, 2)}</span>
        <span
          className={`text-[11px] ${e.randomSource === 1 ? "" : "opacity-40 grayscale"}`}
          title={e.randomSource === 1 ? "Baby genes drawn from the season's Pyth Entropy random seed" : "Baby genes drawn from block data (Pyth seed not revealed yet)"}
        >
          🎲
        </span>
        <span className="ml-auto flex items-center gap-2">
          {lat && <span className="num text-[11px] text-pos">{lat.latencyMs} ms</span>}
          {e.txHash ? <TxLink hash={e.txHash} label={short(e.txHash)} /> : <span className="num text-[11px] text-dim">tx —</span>}
        </span>
      </div>
      <div className="mt-0.5 truncate text-[12px] text-muted">
        <span className="text-neg" title={dead?.name}>
          ✕ {nick(e.eliminatedAgentId, byId)}
        </span>{" "}
        left <span className="num">({pct(deadPnl)})</span> ·{" "}
        <span className="text-pos" title={child?.name}>
          ✦ {nick(e.spawnedAgentId, byId)}
        </span>{" "}
        {e.newcomer ? "flew in (newcomer)" : `born${child ? ` to ${nick(child.parentA, byId)} & ${nick(child.parentB, byId)}` : ""}`}
      </div>
    </div>
  );
}

function SeasonDivider({ season }: { season: number }) {
  return (
    <div className="flex items-center gap-2 border-b border-line bg-pos/5 px-4 py-1.5 text-[11.5px] font-semibold text-pos">
      <RotateCcw className="h-3 w-3" /> Season {season} began · the 4 original creatures returned
    </div>
  );
}
