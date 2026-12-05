"use client";

import { CheckCircle2, TriangleAlert } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { Replay, ReplayPoint } from "@/lib/evolution";

/**
 * "Did evolution work?" — two charts replayed from on-chain data:
 *  1. $1,000 that followed the creatures' vault shares vs $1,000 that just held ETH
 *  2. the pool's average DNA (Risk / Speed / Armor) round by round
 * Colours: categorical dark-mode slots validated for CVD + contrast on the #0b0d10 surface.
 */

const SERIES = {
  vault: "#338ced",
  hodl: "#8a94a6",
  risk: "#e76624",
  speed: "#338ced",
  armor: "#00a888",
};
const ICON: Record<string, string> = {
  crash: "⛈",
  rally: "☀️",
  live: "🌤",
  start: "🏁",
};
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const signed = (n: number, d = 1) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toFixed(d)}`;

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 600, h: 240 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export function Evolution({ replay, season }: { replay: Replay | null; season: number }) {
  if (!replay || replay.points.length < 2)
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-center text-[14px] text-muted">
        Season {season} has no rounds yet. Play a few rounds and this page shows whether evolution beat simply holding ETH.
      </div>
    );
  const pts = replay.points;
  const last = pts[pts.length - 1];
  const vaultPct = (last.vault / 1000 - 1) * 100;
  const hodlPct = (last.hodl / 1000 - 1) * 100;
  const edge = vaultPct - hodlPct;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <div className="text-[12px] text-muted">If you had put $1,000 in at the start of season {season}…</div>
          <div className="mt-0.5 flex items-baseline gap-4 text-[15px]">
            <span>
              <span className="text-muted">Creatures </span>
              <b className="num text-[22px] text-ink">{money(last.vault)}</b>{" "}
              <span className={`num ${vaultPct >= 0 ? "text-pos" : "text-neg"}`}>{signed(vaultPct)}%</span>
            </span>
            <span>
              <span className="text-muted">Just holding ETH </span>
              <b className="num text-[22px] text-ink">{money(last.hodl)}</b>{" "}
              <span className={`num ${hodlPct >= 0 ? "text-pos" : "text-neg"}`}>{signed(hodlPct)}%</span>
            </span>
          </div>
        </div>
        <div className={`rounded-lg border px-3 py-1.5 text-[13px] font-semibold ${edge >= 0 ? "border-pos/50 text-pos" : "border-neg/50 text-neg"}`}>
          {edge >= 0 ? `Evolution is ahead by ${edge.toFixed(1)} points` : `Holding ETH is ahead by ${Math.abs(edge).toFixed(1)} points`} after {pts.length - 1}{" "}
          rounds
        </div>
        <Proof ok={replay.matchesChain} />
      </div>

      <Chart
        title="Value of $1,000"
        points={pts}
        grow={3}
        series={[
          {
            key: "vault",
            label: "Creatures (vault shares)",
            color: SERIES.vault,
            get: (p) => p.vault,
          },
          {
            key: "hodl",
            label: "Just hold ETH",
            color: SERIES.hodl,
            dash: true,
            get: (p) => p.hodl,
          },
        ]}
        fmt={(v) => money(v)}
        tip={(p) => (
          <>
            <Row color={SERIES.vault} label="Creatures" value={`${money(p.vault)} (${signed(p.vaultReturnBps / 100, 2)}% this round)`} />
            <Row color={SERIES.hodl} label="Hold ETH" value={`${money(p.hodl)} (ETH ${signed(p.deltaBps / 100, 2)}%)`} />
          </>
        )}
      />

      <Chart
        title="How the creatures' genes changed (pool average, 1–99)"
        points={pts}
        grow={2}
        domain={[0, 100]}
        series={[
          {
            key: "risk",
            label: "Risk",
            color: SERIES.risk,
            get: (p) => p.dna.risk,
          },
          {
            key: "speed",
            label: "Speed",
            color: SERIES.speed,
            get: (p) => p.dna.speed,
          },
          {
            key: "armor",
            label: "Armor",
            color: SERIES.armor,
            get: (p) => p.dna.armor,
          },
        ]}
        fmt={(v) => v.toFixed(0)}
        tip={(p) => (
          <>
            <Row color={SERIES.risk} label="Risk" value={p.dna.risk.toFixed(0)} />
            <Row color={SERIES.speed} label="Speed" value={p.dna.speed.toFixed(0)} />
            <Row color={SERIES.armor} label="Armor" value={p.dna.armor.toFixed(0)} />
          </>
        )}
      />
      <p className="text-[11.5px] text-dim">
        Replayed in your browser from the contract&apos;s own records (every round&apos;s price move, who left, who was born). The vault does not trade real
        ETH: this is the result of splitting $1,000 by the creatures&apos; on-chain vault shares each round.
      </p>
    </div>
  );
}

function Proof({ ok }: { ok: boolean | null }) {
  if (ok === null) return null;
  return ok ? (
    <div
      className="flex items-center gap-1.5 text-[12px] text-pos"
      title="After replaying every round, each living creature's vault share and all-time profit equal the values stored in the contract"
    >
      <CheckCircle2 className="h-3.5 w-3.5" /> Replay matches the contract exactly
    </div>
  ) : (
    <div className="flex items-center gap-1.5 text-[12px] text-warn">
      <TriangleAlert className="h-3.5 w-3.5" /> Replay does not match the contract (data still loading?)
    </div>
  );
}

function Row({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="h-2 w-2 rounded-full" style={{ background: color }} />
      <span className="text-muted">{label}</span>
      <span className="num ml-auto pl-3 text-ink">{value}</span>
    </div>
  );
}

type Series = {
  key: string;
  label: string;
  color: string;
  dash?: boolean;
  get: (p: ReplayPoint) => number;
};

function Chart({
  title,
  points,
  series,
  grow,
  domain,
  fmt,
  tip,
}: {
  title: string;
  points: ReplayPoint[];
  series: Series[];
  grow: number;
  domain?: [number, number];
  fmt: (v: number) => string;
  tip: (p: ReplayPoint) => React.ReactNode;
}) {
  const [ref, { w, h: height }] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 52, r: 120, t: 10, b: 26 };
  const iw = Math.max(10, w - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const all = series.flatMap((s) => points.map(s.get));
  let [lo, hi] = domain ?? [Math.min(...all), Math.max(...all)];
  if (!domain) {
    const m = Math.max(1, (hi - lo) * 0.12);
    lo -= m;
    hi += m;
  }
  const n = points.length - 1;
  const x = (i: number) => pad.l + (n ? (i / n) * iw : 0);
  const y = (v: number) => pad.t + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const ticks = Array.from({ length: 4 }, (_, k) => lo + ((hi - lo) * k) / 3);
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(iw / 26))));

  // Direct labels at the line ends, nudged apart so they never overlap.
  const ends = series.map((s) => ({ s, y: y(s.get(points[n])) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;

  const onMove = (ev: React.PointerEvent<SVGSVGElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const i = Math.round(((ev.clientX - r.left - pad.l) / iw) * n);
    setHover(i < 0 || i > n ? null : i);
  };
  const hp = hover !== null ? points[hover] : null;

  return (
    <div className="flex min-h-[150px] flex-col rounded-lg border border-line bg-panel/60 p-3" style={{ flex: `${grow} 1 0` }}>
      <div className="mb-1 flex items-center gap-3 text-[12.5px] font-semibold">
        {title}
        <span className="ml-auto flex items-center gap-3 text-[11px] font-normal text-muted">
          {series.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5">
              <svg width="16" height="6" aria-hidden>
                <line x1="0" y1="3" x2="16" y2="3" stroke={s.color} strokeWidth="2" strokeDasharray={s.dash ? "4 3" : undefined} />
              </svg>
              {s.label}
            </span>
          ))}
        </span>
      </div>
      <div ref={ref} className="relative min-h-0 flex-1">
        <svg className="absolute inset-0" width={w} height={height} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={title}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={pad.l + iw} y1={y(t)} y2={y(t)} stroke="#1f242d" />
              <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize="10.5" fill="#8a94a6" className="num">
                {fmt(t)}
              </text>
            </g>
          ))}
          {points.map((p, i) =>
            i % every === 0 || i === n ? (
              <text key={p.round} x={x(i)} y={height - 8} textAnchor="middle" fontSize="10" fill="#5a6372">
                {i === 0 ? "start" : p.round}
              </text>
            ) : null,
          )}
          {series.map((s) => (
            <polyline
              key={s.key}
              points={points.map((p, i) => `${x(i)},${y(s.get(p))}`).join(" ")}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeDasharray={s.dash ? "5 4" : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {ends.map(({ s, y: ly }) => (
            <g key={s.key}>
              <circle cx={x(n)} cy={y(s.get(points[n]))} r={4} fill={s.color} stroke="#12151b" strokeWidth={2} />
              <text x={x(n) + 9} y={ly + 4} fontSize="11" fill="#f3f4f6">
                {s.label.split(" (")[0]}{" "}
                <tspan className="num" fill="#8a94a6">
                  {fmt(s.get(points[n]))}
                </tspan>
              </text>
            </g>
          ))}
          {hp && hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="#8a94a6" strokeDasharray="3 3" />
              {series.map((s) => (
                <circle key={s.key} cx={x(hover)} cy={y(s.get(hp))} r={4.5} fill={s.color} stroke="#12151b" strokeWidth={2} />
              ))}
            </g>
          )}
        </svg>
        {hp && hover !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 w-[230px] rounded-md border border-line bg-raise px-2.5 py-1.5 text-[11.5px] shadow-lg"
            style={{ left: Math.min(Math.max(0, x(hover) + 12), w - 236) }}
          >
            <div className="mb-0.5 font-semibold text-ink">
              {ICON[hp.trigger] ?? "🌤"} {hp.round === 0 ? "Season start" : `Round ${hp.round}`}
              {hp.round > 0 && <span className="num font-normal text-muted"> · ETH ${hp.priceUsd.toFixed(2)}</span>}
            </div>
            {tip(hp)}
          </div>
        )}
      </div>
    </div>
  );
}
