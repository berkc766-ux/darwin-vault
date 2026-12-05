"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AgentView, EpochView } from "@/lib/types";

/**
 * Creature Simulation Arena. Every creature is drawn purely from on-chain state:
 *   size   ← vault share (weight)          spikes ← riskBps (count + length + brightness)
 *   orbit + pulse speed ← |momentumBias|  (contrarians orbit the opposite way)
 *   shell ring ← stopLossBps (tight stop = thick close shell, loose stop = thin wide ring)
 *   body tint ← last epoch PnL (emerald gain / crimson loss)
 * Slots follow the contract's aliveIds, so a newborn appears exactly where its predecessor died.
 */

export type Shock = { mode: "live" | "crash" | "rally"; at: number };

const C = {
  carbon: "#0b0d10",
  raise: "#171b22",
  line: "#1f242d",
  ink: "#f3f4f6",
  muted: "#8a94a6",
  dim: "#5a6372",
  pos: "#00d084",
  neg: "#ff3b5c",
};

const SHOCK_META = {
  crash: { color: C.neg, label: "▼ FLASH CRASH −10% · SHOCKWAVE", push: 1 },
  rally: { color: C.pos, label: "▲ BULL RALLY +12% · SHOCKWAVE", push: -1 },
  live: { color: C.ink, label: "◆ LIVE MARKET TICK · ETH/USD SPOT", push: 0 },
} as const;

const TRIGGER_LABEL: Record<string, string> = { crash: "FLASH CRASH −10%", rally: "BULL RALLY +12%", live: "LIVE MARKET" };

const WAVE_MS = 1800;
const DEATH_MS = 1600;
const BIRTH_MS = 3200;
const BIRTH_DELAY = 900; // the eliminated agent gets the stage first

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
const pct = (bps: number) => `${bps > 0 ? "+" : bps < 0 ? "−" : "±"}${Math.abs(bps / 100).toFixed(1)}%`;

function mix(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * clamp01(t))).join(",")})`;
}

/** Spiky membrane: n spikes whose length grows with risk. */
function membranePath(cx: number, cy: number, r: number, riskBps: number, rot: number) {
  const n = 6 + Math.round(riskBps / 500); // 7..16 spikes
  const spike = r * (0.08 + (riskBps / 5000) * 0.42);
  let d = "";
  for (let k = 0; k < n * 2; k++) {
    const a = rot + (k * Math.PI) / n;
    const rr = k % 2 === 0 ? r + spike : r * 0.94;
    d += `${k === 0 ? "M" : "L"}${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`;
  }
  return `${d}Z`;
}

type Ghost = { id: number; slot: number; at: number };

export function Arena({
  slots,
  byId,
  epoch,
  latest,
  shock,
  status,
}: {
  slots: number[];
  byId: Map<number, AgentView>;
  epoch: number;
  latest: EpochView | null;
  shock: Shock | null;
  status: string | null;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 900, h: 380 });
  const [now, setNow] = useState(0);
  const prevSlots = useRef<number[]>(slots);
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const [births, setBirths] = useState<Record<number, number>>({});

  // Track real pixel size so circles stay round.
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Animation clock.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      setNow(performance.now());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Diff slots → deaths (ghost stays in its slot) and births.
  useEffect(() => {
    const prev = prevSlots.current;
    prevSlots.current = slots;
    if (prev === slots) return;
    const t = performance.now();
    const dead: Ghost[] = [];
    const born: Record<number, number> = {};
    slots.forEach((id, i) => {
      if (!prev.includes(id)) born[id] = t;
      const old = prev[i];
      if (old !== undefined && old !== id && !slots.includes(old)) dead.push({ id: old, slot: i, at: t });
    });
    if (dead.length) setGhosts((g) => [...g.filter((x) => t - x.at < DEATH_MS), ...dead]);
    if (Object.keys(born).length) setBirths((b) => ({ ...b, ...born }));
  }, [slots]);

  const { w, h } = size;
  const TOP = 46; // callout band
  const BOTTOM = 22; // legend band
  const LABELS = 34;
  const slotW = w / 4;
  const EXT = 1.85; // aura / stop-loss shell / offspring ring reach ~1.85x the body radius
  const availH = h - TOP - BOTTOM - LABELS;
  const rMax = Math.max(14, Math.min((slotW / 2 - 10) / EXT, (availH / 2 - 14) / EXT));
  const labelY = (h - TOP - BOTTOM - LABELS) / 2 + TOP + rMax * EXT + 12;
  const rMin = rMax * 0.42;
  const cyBase = TOP + (h - TOP - BOTTOM - LABELS) / 2;
  const t = now / 1000;

  // Shock wave position.
  const waveAge = shock ? now - shock.at : Infinity;
  const waveP = waveAge / WAVE_MS;
  const waveOn = shock && waveP >= 0 && waveP <= 1;
  const waveX = -0.15 * w + waveP * 1.3 * w;
  const waveMeta = shock ? SHOCK_META[shock.mode] : null;

  // Creature geometry for this frame (positions also feed the lineage threads).
  const creatures = slots.map((id, i) => {
    const a = byId.get(id);
    const share = (a?.weight ?? 2500) / 10000;
    const r = rMin + (rMax - rMin) * Math.sqrt(clamp01(share / 0.5));
    const mom = a?.momentumBias ?? 0;
    const dir = mom >= 0 ? 1 : -1;
    const omega = 0.35 + (Math.abs(mom) / 100) * 1.5;
    const phase = (id * 1.7) % (Math.PI * 2);
    const amp = Math.max(3, Math.min(slotW / 2 - r * EXT - 4, 20));
    const ang = dir * t * omega + phase;
    let cx = slotW * (i + 0.5) + amp * Math.sin(ang);
    let cy = cyBase + amp * 0.55 * Math.sin(2 * ang);
    if (waveOn && waveMeta) {
      const near = Math.exp(-Math.pow((cx - waveX) / (0.07 * w), 2));
      cy += near * Math.min(16, rMax * 0.4) * waveMeta.push;
      cx += near * (waveMeta.push === 0 ? 3 * Math.sin(t * 40) : 0);
    }
    const vx = Math.cos(ang);
    const vy = Math.cos(2 * ang);
    const bornAt = births[id];
    const age = bornAt !== undefined ? now - bornAt : Infinity;
    return { id, a, i, r, cx, cy, vx, vy, omega, dir, age };
  });
  const pos = new Map(creatures.map((c) => [c.id, c]));

  return (
    <div ref={wrap} className="relative min-h-0 flex-1 overflow-hidden bg-carbon">
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 block" aria-label="Creature simulation arena">
        <defs>
          <pattern id="arena-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M24 0H0V24" fill="none" stroke={C.line} strokeWidth="0.6" />
          </pattern>
          {waveMeta && (
            <linearGradient id="wave-band" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor={waveMeta.color} stopOpacity="0" />
              <stop offset="0.5" stopColor={waveMeta.color} stopOpacity="0.16" />
              <stop offset="1" stopColor={waveMeta.color} stopOpacity="0" />
            </linearGradient>
          )}
        </defs>
        <rect width={w} height={h} fill="url(#arena-grid)" opacity="0.55" />
        {[1, 2, 3].map((k) => (
          <line key={k} x1={slotW * k} x2={slotW * k} y1={TOP} y2={h - BOTTOM} stroke={C.line} strokeDasharray="2 6" />
        ))}

        {/* market shockwave */}
        {waveOn && waveMeta && (
          <g>
            <rect x={waveX - 0.1 * w} y={0} width={0.2 * w} height={h} fill="url(#wave-band)" />
            <path
              d={Array.from({ length: 41 }, (_, k) => {
                const y = (k / 40) * h;
                const x = waveX + Math.sin(k * 0.55 + t * 9) * 7;
                return `${k ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
              }).join("")}
              fill="none"
              stroke={waveMeta.color}
              strokeWidth="1.5"
              opacity={0.85 * (1 - waveP * 0.5)}
            />
          </g>
        )}

        {/* lineage threads: parents → newborn */}
        {creatures.map((c) => {
          if (!c.a || c.age > BIRTH_MS) return null;
          if (c.age < BIRTH_DELAY) return null;
          const fade = 1 - clamp01((c.age - 2200) / 1000);
          return [c.a.parentA, c.a.parentB].map((pid) => {
            const p = pos.get(pid);
            if (!p) return null;
            return (
              <line
                key={`${c.id}-${pid}`}
                x1={p.cx}
                y1={p.cy}
                x2={c.cx}
                y2={c.cy}
                stroke={C.pos}
                strokeWidth="1.2"
                strokeDasharray="4 5"
                strokeDashoffset={-now / 30}
                opacity={0.8 * fade}
              />
            );
          });
        })}

        {/* living creatures */}
        {creatures.map((c) => {
          const a = c.a;
          if (!a) return null;
          const growing = c.age < BIRTH_MS;
          const grow = growing ? easeOut((c.age - BIRTH_DELAY) / 700) : 1;
          if (grow <= 0) return null;
          const r = c.r * grow * (1 + 0.035 * Math.sin(t * c.omega * 2.4));
          const risk = a.riskBps / 5000;
          const slTight = 1 - (a.stopLossBps - 200) / 2300; // 1 = tight stop
          const shellR = r * (1.42 + (1 - slTight) * 0.3);
          const tint = a.lastEpochPnlBps > 0 ? C.pos : a.lastEpochPnlBps < 0 ? C.neg : C.muted;
          const isNew = epoch > 0 && a.bornEpoch === epoch;
          const ringQ = clamp01((c.age - BIRTH_DELAY) / 1300);
          const nx = c.cx + c.vx * r * 0.32 * c.dir;
          const ny = c.cy + c.vy * r * 0.22 * c.dir;
          return (
            <g key={a.id}>
              {/* risk aura */}
              <circle cx={c.cx} cy={c.cy} r={r * 1.75} fill={tint} opacity={0.025 + risk * 0.06} />
              {/* stop-loss shell */}
              <circle
                cx={c.cx}
                cy={c.cy}
                r={shellR}
                fill="none"
                stroke={C.muted}
                strokeOpacity={0.35 + slTight * 0.45}
                strokeWidth={0.8 + slTight * 3}
                strokeDasharray={`${4 + slTight * 14} ${3 + (1 - slTight) * 7}`}
                transform={`rotate(${(t * 12 * c.dir) % 360} ${c.cx} ${c.cy})`}
              />
              {/* membrane (risk spikes) */}
              <path
                d={membranePath(c.cx, c.cy, r, a.riskBps, t * (0.15 + risk * 0.6) * c.dir)}
                fill={C.raise}
                stroke={mix(C.dim, C.ink, 0.25 + risk * 0.75)}
                strokeWidth={1 + risk * 0.8}
                strokeLinejoin="round"
              />
              {/* body tinted by last epoch PnL */}
              <circle cx={c.cx} cy={c.cy} r={r * 0.78} fill={tint} fillOpacity={0.16} stroke={tint} strokeOpacity={0.5} strokeWidth="1" />
              {/* nucleus leans into its direction of travel */}
              <circle cx={nx} cy={ny} r={Math.max(3, r * 0.2)} fill={C.ink} opacity={0.9} />
              <circle cx={nx} cy={ny} r={Math.max(1.5, r * 0.08)} fill={C.carbon} />

              {/* birth: expanding emerald ring + persistent dashed ring while newest */}
              {growing && ringQ < 1 && (
                <circle cx={c.cx} cy={c.cy} r={shellR * (1 + ringQ * 1.1)} fill="none" stroke={C.pos} strokeWidth={2.5 * (1 - ringQ)} opacity={1 - ringQ} />
              )}
              {isNew && (
                <circle
                  cx={c.cx}
                  cy={c.cy}
                  r={shellR + 7}
                  fill="none"
                  stroke={C.pos}
                  strokeWidth="1.5"
                  strokeDasharray="3 5"
                  transform={`rotate(${(-t * 25) % 360} ${c.cx} ${c.cy})`}
                />
              )}
              {(isNew || growing) && (
                <text x={c.cx} y={c.cy - shellR - 14} textAnchor="middle" className="num" fontSize="10.5" fontWeight="700" fill={C.pos}>
                  ✚ {growing ? "BORN" : "NEW OFFSPRING"} · #{a.parentA} × #{a.parentB}
                </text>
              )}

              {/* labels */}
              <text x={slotW * (c.i + 0.5)} y={labelY} textAnchor="middle" className="num" fontSize="12" fontWeight="700" fill={C.ink}>
                {a.name}
              </text>
              <text x={slotW * (c.i + 0.5)} y={labelY + 14} textAnchor="middle" className="num" fontSize="10" fill={C.muted}>
                GEN {a.generation} · {(a.weight / 100).toFixed(1)}% VAULT ·{" "}
                <tspan fill={tint}>{pct(a.lastEpochPnlBps)}</tspan>
              </text>
            </g>
          );
        })}
        {/* eliminated ghosts (drawn on top so the fade reads over the newborn) */}
        {ghosts.map((g) => {
          const a = byId.get(g.id);
          const age = now - g.at;
          if (!a || age > DEATH_MS || age < 0) return null;
          const q = clamp01(age / DEATH_MS);
          const cx = slotW * (g.slot + 0.5);
          const r = rMax * 0.7 * (1 - 0.65 * easeOut(q));
          return (
            <g key={`ghost-${g.id}-${g.at}`} opacity={1 - q}>
              <path d={membranePath(cx, cyBase, r, a.riskBps, q * 2)} fill={C.neg} fillOpacity={0.12} stroke={C.neg} strokeWidth="1.5" />
              <path d={`M${cx - r * 0.5},${cyBase - r * 0.5}L${cx + r * 0.5},${cyBase + r * 0.5}M${cx + r * 0.5},${cyBase - r * 0.5}L${cx - r * 0.5},${cyBase + r * 0.5}`} stroke={C.neg} strokeWidth="2.5" />
              <text x={cx} y={cyBase - rMax * EXT} textAnchor="middle" className="num" fontSize="11" fontWeight="700" fill={C.neg}>
                ✕ ELIMINATED
              </text>
              <text x={cx} y={labelY} textAnchor="middle" className="num" fontSize="11" fill={C.neg} textDecoration="line-through">
                {a.name} {pct(a.lastEpochPnlBps)}
              </text>
            </g>
          );
        })}

      </svg>

      {/* plain-language event callout */}
      <div className="pointer-events-none absolute top-2.5 left-3 right-3 flex items-start gap-3">
        <div className="num min-w-0 text-[11px] leading-[17px]">
          {status ? (
            <div className="font-bold tracking-wider text-ink">{status}</div>
          ) : latest ? (
            <div className="truncate font-bold tracking-wider text-muted">
              LATEST · EPOCH #{latest.epochId} · {TRIGGER_LABEL[latest.triggerType] ?? latest.triggerType.toUpperCase()} · Δ {pct(latest.priceDeltaBps)}
            </div>
          ) : (
            <div className="font-bold tracking-wider text-muted">GENESIS POOL · 4 SEED STRATEGIES · NO EPOCHS YET</div>
          )}
          {latest && (
            <div className="truncate text-muted">
              <span className="text-neg">✕ {byId.get(latest.eliminatedAgentId)?.name} eliminated</span>
              {" "}({pct(byId.get(latest.eliminatedAgentId)?.lastEpochPnlBps ?? 0)} this epoch) <span className="text-dim">→</span>{" "}
              <span className="text-pos">✚ {byId.get(latest.spawnedAgentId)?.name} born</span> from #{byId.get(latest.spawnedAgentId)?.parentA}{" "}
              {byId.get(byId.get(latest.spawnedAgentId)?.parentA ?? 0)?.name} × #{byId.get(latest.spawnedAgentId)?.parentB}{" "}
              {byId.get(byId.get(latest.spawnedAgentId)?.parentB ?? 0)?.name}
            </div>
          )}
        </div>
        {waveOn && waveMeta && (
          <div className="num ml-auto shrink-0 border px-2 py-0.5 text-[10.5px] font-bold tracking-wider" style={{ color: waveMeta.color, borderColor: waveMeta.color }}>
            {waveMeta.label}
          </div>
        )}
      </div>

      {/* legend: how DNA maps to the creature */}
      <div className="num pointer-events-none absolute right-3 bottom-1.5 left-3 flex justify-between text-[9.5px] tracking-wider text-dim">
        <span>SIZE = VAULT SHARE · SPIKES = RISK · SPEED = MOMENTUM · SHELL = STOP-LOSS · TINT = LAST EPOCH PnL</span>
        <span>SLOTS = ON-CHAIN aliveIds</span>
      </div>
    </div>
  );
}
