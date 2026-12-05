"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AgentView, EpochView } from "@/lib/types";
import { bodyColors, CreatureBody, moodOf, type Mood } from "./Creature";

/**
 * Creature Simulation Arena. Creatures are drawn from on-chain state only (see Creature.tsx).
 * Slots follow the contract's aliveIds, so a newborn appears exactly where its predecessor fell.
 */

export type Shock = { mode: "live" | "crash" | "rally"; at: number };

const C = { line: "#1f242d", ink: "#f3f4f6", muted: "#8a94a6", dim: "#5a6372", pos: "#00d084", neg: "#ff3b5c", heart: "#ff7aa2" };

const SHOCK_META = {
  crash: { color: C.neg, label: "▼ FLASH CRASH −10% · SHOCKWAVE", push: 1 },
  rally: { color: C.pos, label: "▲ BULL RALLY +12% · SHOCKWAVE", push: -1 },
  live: { color: C.ink, label: "◆ LIVE MARKET TICK · ETH/USD", push: 0 },
} as const;

const TRIGGER_LABEL: Record<string, string> = { crash: "Flash crash −10%", rally: "Bull rally +12%", live: "Live market" };

const WAVE_MS = 1800;
const DEATH_MS = 1700;
const BIRTH_MS = 3400;
const BIRTH_DELAY = 900; // the eliminated creature gets the stage first

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
const easeOutBack = (x: number) => {
  const c = 1.9;
  const p = clamp01(x) - 1;
  return 1 + (c + 1) * p * p * p + c * p * p;
};
const pct = (bps: number) => `${bps > 0 ? "+" : bps < 0 ? "−" : "±"}${Math.abs(bps / 100).toFixed(1)}%`;
const heart = (x: number, y: number, s: number) =>
  `M${x},${y + s * 0.35}C${x - s * 1.1},${y - s * 0.4} ${x - s * 0.45},${y - s * 1.05} ${x},${y - s * 0.45}C${x + s * 0.45},${y - s * 1.05} ${x + s * 1.1},${y - s * 0.4} ${x},${y + s * 0.35}Z`;

type Ghost = { id: number; slot: number; at: number };

export function Arena({
  slots,
  byId,
  hues,
  epoch,
  latest,
  shock,
  status,
}: {
  slots: number[];
  byId: Map<number, AgentView>;
  hues: Map<number, number>;
  epoch: number;
  latest: EpochView | null;
  shock: Shock | null;
  status: string | null;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 900, h: 440 });
  const [now, setNow] = useState(0);
  const prevSlots = useRef<number[]>(slots);
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const [births, setBirths] = useState<Record<number, number>>({});

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      setNow(performance.now());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Diff slots → eliminations (ghost keeps its slot) and births.
  useEffect(() => {
    const prev = prevSlots.current;
    prevSlots.current = slots;
    if (prev === slots) return;
    const at = performance.now();
    const dead: Ghost[] = [];
    const born: Record<number, number> = {};
    slots.forEach((id, i) => {
      if (!prev.includes(id)) born[id] = at;
      const old = prev[i];
      if (old !== undefined && old !== id && !slots.includes(old)) dead.push({ id: old, slot: i, at });
    });
    if (dead.length) setGhosts((g) => [...g.filter((x) => at - x.at < DEATH_MS), ...dead]);
    if (Object.keys(born).length) setBirths((b) => ({ ...b, ...born }));
  }, [slots]);

  const { w, h } = size;
  const TOP = 48;
  const BOTTOM = 22;
  const LABELS = 36;
  const groundY = h - BOTTOM - LABELS;
  const slotW = w / 4;
  const rMax = Math.max(14, Math.min((slotW / 2 - 10) / 1.6, (groundY - TOP - 18) / 3.1));
  const rMin = rMax * 0.5;
  const t = now / 1000;

  const waveP = shock ? (now - shock.at) / WAVE_MS : -1;
  const waveOn = !!shock && waveP >= 0 && waveP <= 1;
  const waveX = -0.15 * w + waveP * 1.3 * w;
  const waveMeta = shock ? SHOCK_META[shock.mode] : null;

  const creatures = slots.map((id, i) => {
    const a = byId.get(id);
    const hue = hues.get(id) ?? 200;
    const share = (a?.weight ?? 2500) / 10000;
    const r = rMin + (rMax - rMin) * Math.sqrt(clamp01(share / 0.5));
    const pace = Math.abs(a?.momentumBias ?? 0) / 100;
    const dir = (a?.momentumBias ?? 0) >= 0 ? 1 : -1;
    const phase = (id * 1.7) % (Math.PI * 2);
    const amp = Math.max(2, Math.min(slotW / 2 - r * 1.5 - 6, 18));
    const ang = dir * t * (0.35 + pace * 0.6) + phase;
    let x = slotW * (i + 0.5) + amp * Math.sin(ang);
    const vx = dir * Math.cos(ang);
    const freq = 0.8 + pace * 1.9;
    const hp = Math.abs(Math.sin(Math.PI * t * freq + phase));
    const hop = r * (0.04 + pace * 0.32) * hp;
    let squash = 1 + 0.16 * Math.pow(1 - hp, 6) * (0.4 + pace) - 0.05 * hp * pace;
    let y = groundY - r * 0.98 - hop;
    let near = 0;
    if (waveOn && waveMeta) {
      near = Math.exp(-Math.pow((x - waveX) / (0.08 * w), 2));
      if (waveMeta.push > 0) {
        y += near * r * 0.18;
        squash += near * 0.22;
      } else if (waveMeta.push < 0) {
        y -= near * r * 0.5;
        squash -= near * 0.12;
      } else x += near * 3 * Math.sin(t * 40);
    }
    const age = births[id] !== undefined ? now - births[id] : Infinity;
    return { id, a, i, hue, r, x, y, vx, hop, squash, pace, near, age };
  });
  const pos = new Map(creatures.map((c) => [c.id, c]));

  return (
    <div ref={wrap} className="relative min-h-0 flex-1 overflow-hidden bg-carbon">
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 block" aria-label="Creature simulation arena">
        <defs>
          <pattern id="arena-dots" width="22" height="22" patternUnits="userSpaceOnUse">
            <circle cx="11" cy="11" r="0.9" fill="#2a303b" />
          </pattern>
          <linearGradient id="arena-floor" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#1a1f28" stopOpacity="0.9" />
            <stop offset="1" stopColor="#0b0d10" stopOpacity="0" />
          </linearGradient>
          {waveMeta && (
            <linearGradient id="wave-band" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor={waveMeta.color} stopOpacity="0" />
              <stop offset="0.5" stopColor={waveMeta.color} stopOpacity="0.18" />
              <stop offset="1" stopColor={waveMeta.color} stopOpacity="0" />
            </linearGradient>
          )}
        </defs>
        <rect width={w} height={h} fill="url(#arena-dots)" />
        <rect x={0} y={groundY} width={w} height={h - groundY} fill="url(#arena-floor)" />
        <line x1={0} x2={w} y1={groundY} y2={groundY} stroke="#2a303b" strokeWidth="1.5" />

        {/* market shockwave */}
        {waveOn && waveMeta && (
          <g>
            <rect x={waveX - 0.1 * w} y={0} width={0.2 * w} height={h} fill="url(#wave-band)" />
            <path
              d={Array.from({ length: 41 }, (_, k) => {
                const yy = (k / 40) * h;
                const xx = waveX + Math.sin(k * 0.55 + t * 9) * 7;
                return `${k ? "L" : "M"}${xx.toFixed(1)},${yy.toFixed(1)}`;
              }).join("")}
              fill="none"
              stroke={waveMeta.color}
              strokeWidth="2"
              strokeLinecap="round"
              opacity={0.85 * (1 - waveP * 0.5)}
            />
          </g>
        )}

        {/* lineage threads: hearts travel from both parents to the newborn */}
        {creatures.map((c) => {
          if (!c.a || c.age > BIRTH_MS || c.age < BIRTH_DELAY) return null;
          const fade = 1 - clamp01((c.age - 2400) / 1000);
          return [c.a.parentA, c.a.parentB].map((pid) => {
            const p = pos.get(pid);
            if (!p) return null;
            const q = ((c.age - BIRTH_DELAY) / 900) % 1;
            return (
              <g key={`${c.id}-${pid}`} opacity={fade}>
                <line x1={p.x} y1={p.y} x2={c.x} y2={c.y} stroke={C.pos} strokeWidth="1.4" strokeDasharray="4 6" strokeDashoffset={-now / 30} opacity={0.75} />
                <path d={heart(p.x + (c.x - p.x) * q, p.y + (c.y - p.y) * q, 6)} fill={C.heart} />
              </g>
            );
          });
        })}

        {/* living creatures */}
        {creatures.map((c) => {
          const a = c.a;
          if (!a) return null;
          const growing = c.age < BIRTH_MS;
          const grow = growing ? easeOutBack((c.age - BIRTH_DELAY) / 750) : 1;
          if (grow <= 0.01) return null;
          const isNew = epoch > 0 && a.bornEpoch === epoch;
          const mood: Mood = c.near > 0.35 ? "shocked" : isNew ? "happy" : moodOf(a.lastEpochPnlBps);
          const look: [number, number] = waveOn ? [Math.sign(waveX - c.x) * Math.min(1, Math.abs(waveX - c.x) / 60), -0.3] : [c.vx * 0.7, 0.15 * Math.sin(t * 0.7 + a.id)];
          const col = bodyColors(c.hue, mood);
          const r = c.r;
          const ringQ = clamp01((c.age - BIRTH_DELAY) / 1200);
          const labelX = slotW * (c.i + 0.5);
          const chipY = c.y - r * 1.95 - 6;
          return (
            <g key={a.id}>
              {/* shadow */}
              <ellipse cx={c.x} cy={groundY + 1} rx={r * 0.78 * grow * (1 - (0.3 * c.hop) / (r * 0.4 + 1))} ry={r * 0.1 * grow} fill="#000" opacity={0.45} />
              {/* PACE trail */}
              {c.pace > 0.35 &&
                [1, 2].map((k) => (
                  <ellipse key={k} cx={c.x - c.vx * r * 0.42 * k} cy={c.y + r * 0.1} rx={r * (0.9 - 0.12 * k) * grow} ry={r * (0.75 - 0.1 * k) * grow} fill={col.body} opacity={(0.14 / k) * c.pace} />
                ))}
              <g transform={`translate(${c.x.toFixed(1)} ${c.y.toFixed(1)}) scale(${grow.toFixed(3)})`}>
                <CreatureBody
                  r={r}
                  hue={c.hue}
                  dna={a}
                  mood={mood}
                  t={t}
                  seed={a.id}
                  look={look}
                  squash={c.squash}
                  newborn={isNew}
                  bigLoss={a.lastEpochPnlBps <= -300}
                />
              </g>
              {/* birth burst */}
              {growing && ringQ > 0 && ringQ < 1 && (
                <circle cx={c.x} cy={c.y} r={r * (1.3 + ringQ * 1.3)} fill="none" stroke={C.pos} strokeWidth={3 * (1 - ringQ)} opacity={1 - ringQ} />
              )}
              {/* floating callout above head */}
              {isNew || growing ? (
                <text x={c.x} y={chipY} textAnchor="middle" className="num" fontSize="11" fontWeight="700" fill={C.pos}>
                  ✦ NEWBORN · #{a.parentA} × #{a.parentB}
                </text>
              ) : (
                <text x={c.x} y={chipY} textAnchor="middle" className="num" fontSize="11.5" fontWeight="700" fill={a.lastEpochPnlBps > 0 ? C.pos : a.lastEpochPnlBps < 0 ? C.neg : C.muted}>
                  {a.lastEpochPnlBps > 0 ? "▲" : a.lastEpochPnlBps < 0 ? "▼" : "•"} {pct(a.lastEpochPnlBps)}
                </text>
              )}
              {/* name plate under the ground line */}
              <text x={labelX} y={groundY + 17} textAnchor="middle" className="num" fontSize="12.5" fontWeight="700" fill={col.name}>
                {a.name}
              </text>
              <text x={labelX} y={groundY + 31} textAnchor="middle" className="num" fontSize="10" fill={C.muted}>
                GEN {a.generation} · VAULT {(a.weight / 100).toFixed(1)}%
              </text>
            </g>
          );
        })}

        {/* eliminated: X-eyes, greys out, floats up with a halo (drawn on top) */}
        {ghosts.map((g) => {
          const a = byId.get(g.id);
          const age = now - g.at;
          if (!a || age > DEATH_MS || age < 0) return null;
          const q = clamp01(age / DEATH_MS);
          const r = rMax * 0.65;
          const cx = slotW * (g.slot + 0.5);
          const cy = groundY - r * 0.98 - easeOut(q) * r * 1.3;
          return (
            <g key={`ghost-${g.id}-${g.at}`} opacity={1 - q * q}>
              <g transform={`translate(${cx.toFixed(1)} ${cy.toFixed(1)})`}>
                <CreatureBody r={r} hue={hues.get(g.id) ?? 0} dna={a} mood="dead" t={now / 1000} seed={a.id} shield={false} />
                <ellipse cx={0} cy={-r * 1.55} rx={r * 0.38} ry={r * 0.1} fill="none" stroke="#f5e6a3" strokeWidth="2" />
              </g>
              <text x={cx} y={cy - r * 1.95} textAnchor="middle" className="num" fontSize="12" fontWeight="700" fill={C.neg}>
                ✕ ELIMINATED {pct(a.lastEpochPnlBps)}
              </text>
              <text x={cx} y={groundY + 17} textAnchor="middle" className="num" fontSize="12.5" fill={C.neg} textDecoration="line-through">
                {a.name}
              </text>
            </g>
          );
        })}
      </svg>

      {/* plain-language event callout */}
      <div className="pointer-events-none absolute top-2.5 right-3 left-3 flex items-start gap-3">
        <div className="min-w-0 text-[12px] leading-[18px]">
          {status ? (
            <div className="num font-bold tracking-wide text-ink">{status}</div>
          ) : latest ? (
            <div className="num truncate font-bold tracking-wide text-muted">
              Round #{latest.epochId} · {TRIGGER_LABEL[latest.triggerType] ?? latest.triggerType} · ETH {pct(latest.priceDeltaBps)}
            </div>
          ) : (
            <div className="num font-bold text-muted">Genesis pool · 4 founding creatures · no rounds yet</div>
          )}
          {latest && (
            <div className="truncate text-muted">
              <span className="font-semibold text-neg">✕ {byId.get(latest.eliminatedAgentId)?.name} was eliminated</span>{" "}
              ({pct(byId.get(latest.eliminatedAgentId)?.lastEpochPnlBps ?? 0)}) <span className="text-dim">→</span>{" "}
              <span className="font-semibold text-pos">✦ {byId.get(latest.spawnedAgentId)?.name} was born</span> to #{byId.get(latest.spawnedAgentId)?.parentA} ×
              #{byId.get(latest.spawnedAgentId)?.parentB}
            </div>
          )}
        </div>
        {waveOn && waveMeta && (
          <div className="num ml-auto shrink-0 rounded-sm border px-2 py-0.5 text-[10.5px] font-bold tracking-wider" style={{ color: waveMeta.color, borderColor: waveMeta.color }}>
            {waveMeta.label}
          </div>
        )}
      </div>

      {/* legend */}
      <div className="pointer-events-none absolute right-3 bottom-1.5 left-3 text-[10px] text-dim">
        Bigger = more of the vault · Crest = aggression · Bounce = pace · Bubble = shield · Face = how the last round went
      </div>
    </div>
  );
}
