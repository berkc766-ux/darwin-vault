"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Life, Replay } from "@/lib/evolution";
import { nickOf } from "@/lib/names";
import type { AgentView } from "@/lib/types";
import { ratings } from "./Creature";

/**
 * The season's family tree as a timeline: one row per spot on the island (the contract's 4 pool
 * slots), one bar per creature's life from the round it appeared to the round it was eliminated,
 * and curves from both parents into every child. Hover a creature to light up its ancestors.
 */

const ICON: Record<string, string> = { crash: "⛈", rally: "☀️", live: "🌤" };
const PER_ROUND = 46;
const pct = (bps: number) => `${bps > 0 ? "+" : bps < 0 ? "−" : "±"}${Math.abs(bps / 100).toFixed(1)}%`;

export function FamilyTree({ replay, byId, hues, season }: { replay: Replay | null; byId: Map<number, AgentView>; hues: Map<number, number>; season: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 900, h: 420 });
  const [hover, setHover] = useState<number | null>(null);
  const rounds = replay ? replay.points.length - 1 : 0;
  const hasReplay = replay !== null;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasReplay]); // the box only exists once there is a replay to draw
  // Newest rounds live on the right: keep them in view as the tree grows.
  useLayoutEffect(() => {
    const el = box.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [rounds]);

  if (!replay)
    return <div className="flex flex-1 items-center justify-center text-[14px] text-muted">Reading season {season}&apos;s family from the chain…</div>;

  const lives = replay.lives;
  const byLife = new Map(lives.map((l) => [l.id, l]));
  const ancestors = new Set<number>();
  const walk = (id: number) => {
    if (ancestors.has(id)) return;
    ancestors.add(id);
    byLife.get(id)?.parents?.forEach(walk);
  };
  if (hover !== null) walk(hover);

  const pad = { l: 16, r: 40, t: 14, b: 34 };
  const width = Math.max(size.w, pad.l + pad.r + (rounds + 1.2) * PER_ROUND);
  const laneH = (size.h - pad.t - pad.b) / 4;
  const x = (round: number) => pad.l + round * PER_ROUND + 18;
  const yLane = (slot: number) => pad.t + laneH * slot + laneH / 2;
  const barH = Math.min(30, laneH * 0.42);
  // a life ends just before the round its successor appears in, so neighbours never touch
  const end = (l: Life) => (l.died !== null ? x(l.died) - 5 : x(rounds + 0.85));
  const dim = (id: number) => (hover === null || ancestors.has(id) ? 1 : 0.22);
  const color = (id: number, l: number, a = 1) => `hsl(${hues.get(id) ?? 200} 62% ${l}% / ${a})`;
  const hv = hover !== null ? byId.get(hover) : undefined;
  const hl = hover !== null ? byLife.get(hover) : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 px-4 pt-3 pb-1 text-[12px] text-muted">
        <span className="text-[13px] font-semibold text-ink">Season {season} family tree</span>
        <span>Each row is one of the 4 spots on the island · a bar is one creature&apos;s life · curves connect parents to their baby</span>
        <span className="ml-auto">👑 original · 🥚 born · 🎈 newcomer · ✕ eliminated</span>
      </div>
      <div className="relative min-h-0 flex-1">
        <div ref={box} className="scroll-thin absolute inset-0 overflow-x-auto overflow-y-hidden">
          <svg width={width} height={size.h} onPointerLeave={() => setHover(null)}>
            {/* round grid + weather */}
            {replay.points.map((p) =>
              p.round === 0 ? null : (
                <g key={p.round}>
                  <line x1={x(p.round)} x2={x(p.round)} y1={pad.t} y2={size.h - pad.b} stroke="#1f242d" strokeDasharray="2 4" />
                  <text x={x(p.round)} y={size.h - 18} textAnchor="middle" fontSize="11">
                    {ICON[p.trigger] ?? "🌤"}
                  </text>
                  <text x={x(p.round)} y={size.h - 5} textAnchor="middle" fontSize="9.5" fill="#5a6372">
                    R{p.round}
                  </text>
                </g>
              ),
            )}
            {[0, 1, 2, 3].map((s) => (
              <line key={s} x1={pad.l} x2={width - 8} y1={yLane(s)} y2={yLane(s)} stroke="#171b22" strokeWidth={barH + 8} strokeLinecap="round" />
            ))}

            {/* parent → child curves */}
            {lives.map((l) =>
              (l.parents ?? []).map((pid) => {
                const p = byLife.get(pid);
                if (!p) return null;
                const x0 = x(l.born) - PER_ROUND * 0.7;
                const y0 = yLane(p.slot);
                const x1 = x(l.born) + 3;
                const y1 = yLane(l.slot);
                const on = hover !== null && ancestors.has(l.id) && ancestors.has(pid);
                return (
                  <path
                    key={`${l.id}-${pid}`}
                    d={`M${x0},${y0} C${x0 + PER_ROUND * 0.45},${y0} ${x1 - PER_ROUND * 0.45},${y1} ${x1},${y1}`}
                    fill="none"
                    stroke={color(pid, 70, on ? 0.95 : hover === null ? 0.55 : 0.12)}
                    strokeWidth={on ? 2.5 : 1.6}
                  />
                );
              }),
            )}

            {/* lives */}
            {lives.map((l) => {
              const a = byId.get(l.id);
              if (!a) return null;
              const x0 = l.born === 0 ? x(0) : x(l.born) + 3;
              const x1 = end(l);
              const y = yLane(l.slot);
              const badge = l.origin === 0 ? "👑" : l.origin === 2 ? "🎈" : "🥚";
              const label = `${nickOf(a)}`;
              const dead = l.died !== null;
              const room = x1 - x0 - barH - (dead ? 16 : 4);
              const roomyCross = x1 - x0 > barH + 12;
              return (
                <g key={l.id} opacity={dim(l.id)} onPointerEnter={() => setHover(l.id)} style={{ cursor: "pointer" }}>
                  <rect
                    x={x0}
                    y={y - barH / 2}
                    width={Math.max(6, x1 - x0)}
                    height={barH}
                    rx={barH / 2}
                    fill={color(l.id, 50, 0.28)}
                    stroke={color(l.id, 62, 0.9)}
                    strokeWidth={hover === l.id ? 2.2 : 1.2}
                  />
                  <circle cx={x0 + barH / 2} cy={y} r={barH / 2 - 3} fill={color(l.id, 64)} stroke={dead && !roomyCross ? "#ff3b5c" : "none"} strokeWidth={2} />
                  <text x={x0 + barH / 2} y={y + 4} textAnchor="middle" fontSize={barH * 0.42}>
                    {badge}
                  </text>
                  {room > 58 && (
                    <text x={x0 + barH + 4} y={y + 4} fontSize="11.5" fontWeight={700} fill={color(l.id, 80)}>
                      {label}
                      {room > 120 && (
                        <tspan fill="#8a94a6" fontWeight={400}>
                          {" "}
                          · gen {a.generation}
                        </tspan>
                      )}
                    </text>
                  )}
                  {dead && roomyCross && (
                    <text x={x1 - 11} y={y + 4} fontSize="12" fontWeight={700} fill="#ff3b5c">
                      ✕
                    </text>
                  )}
                  {/* generous hit target */}
                  <rect x={x0 - 4} y={y - laneH / 2 + 2} width={Math.max(14, x1 - x0 + 16)} height={laneH - 4} fill="transparent" />
                </g>
              );
            })}
          </svg>
        </div>

        {hv && hl && (
          <div className="pointer-events-none absolute top-2 right-3 z-10 w-[250px] rounded-lg border border-line bg-raise/95 px-3 py-2 text-[12px] shadow-xl backdrop-blur-sm">
            <div className="flex items-baseline gap-1.5">
              <b className="text-[14px]" style={{ color: color(hv.id, 74) }}>
                {nickOf(hv)}
              </b>
              <span className="num text-[10.5px] text-dim">
                {hv.name} · gen {hv.generation}
              </span>
            </div>
            <div className="mt-0.5 text-muted">
              {hl.origin === 0 ? "Original creature" : hl.origin === 2 ? `Flew in as a newcomer in round ${hl.born}` : `Born in round ${hl.born}`}
              {hl.died !== null ? ` · left in round ${hl.died}` : " · still alive"}
            </div>
            <div className="mt-1 flex gap-3">
              <span>
                Profit <b className={`num ${hl.cumPnlBps > 0 ? "text-pos" : hl.cumPnlBps < 0 ? "text-neg" : ""}`}>{pct(hl.cumPnlBps)}</b>
              </span>
              <span className="num text-muted">
                R {ratings(hv).aggression} · S {ratings(hv).pace} · A {ratings(hv).shield}
              </span>
            </div>
            {hl.parents && <div className="mt-0.5 text-dim">Highlighted: its parents, grandparents and beyond</div>}
          </div>
        )}
      </div>
    </div>
  );
}
