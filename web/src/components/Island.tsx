"use client";

import { Loader2, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { nick } from "@/lib/names";
import { roundOf, type Round } from "@/lib/rounds";
import { setSoundEnabled, sfx, soundEnabled, unlock } from "@/lib/sfx";
import type { AgentView, EpochView } from "@/lib/types";
import { bodyColors, CreatureBody, moodOf, type Mood } from "./Creature";

/**
 * The Island: a small world where every on-chain round is acted out.
 *
 *   1. Market moves   weather from the round's real trigger + price move
 *   2. Race for food  food = profit; each creature's result is recomputed exactly from its DNA
 *   3. Weakest leaves the creature the contract eliminated faints and drifts away
 *   4. Best two breed the child's real parents meet, an egg hatches into the real child
 *
 * Nothing here decides an outcome: the scene is a replay of what the transaction already did.
 */

export type Mode = "live" | "crash" | "rally";
type UV = [number, number];

const PH = { weather: 1500, forage: 3200, out: 2100, mate: 3800, settle: 1500 };
const B1 = PH.weather;
const B2 = B1 + PH.forage;
const B3 = B2 + PH.out;
const B4 = B3 + PH.mate;
const TOTAL = B4 + PH.settle;

const C = { ink: "#f3f4f6", muted: "#8a94a6", pos: "#00d084", neg: "#ff3b5c", heart: "#ff7aa2", food: "#ffc94a", foodDark: "#c98a12" };
const HOMES: UV[] = [
  [-0.62, 0.08],
  [-0.2, -0.52],
  [0.2, 0.5],
  [0.62, -0.12],
];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => {
  const p = clamp01(x);
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
};
const easeOut = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
const easeOutBack = (x: number) => {
  const p = clamp01(x) - 1;
  return 1 + 2.9 * p * p * p + 1.9 * p * p;
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerpUV = (a: UV, b: UV, k: number): UV => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
const pct = (bps: number, d = 1) => `${bps > 0 ? "+" : bps < 0 ? "−" : "±"}${Math.abs(bps / 100).toFixed(d)}%`;
const heart = (x: number, y: number, s: number) =>
  `M${x},${y + s * 0.35}C${x - s * 1.1},${y - s * 0.4} ${x - s * 0.45},${y - s * 1.05} ${x},${y - s * 0.45}C${x + s * 0.45},${y - s * 1.05} ${x + s * 1.1},${y - s * 0.4} ${x},${y + s * 0.35}Z`;

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampDisk([u, v]: UV, max = 0.92): UV {
  const d = Math.hypot(u, v);
  return d > max ? [(u / d) * max, (v / d) * max] : [u, v];
}

/** Idle stroll around the creature's home spot. Faster for higher PACE (|momentum|). */
function wander(slot: number, a: AgentView | undefined, t: number): UV {
  const [hu, hv] = HOMES[slot % HOMES.length];
  const pace = a ? Math.abs(a.momentumBias) / 100 : 0.5;
  const s = (a?.id ?? slot + 1) * 1.618;
  const k = 0.35 + pace * 0.65;
  return clampDisk([
    hu + 0.17 * Math.sin(t * 0.42 * k + s) + 0.06 * Math.sin(t * 1.1 * k + s * 2.3),
    hv + 0.24 * Math.sin(t * 0.36 * k + s * 1.3) + 0.08 * Math.cos(t * 0.9 * k + s),
  ]);
}

const NEWCOMER_AT = 0.12; // fraction of the mating phase when a newcomer's balloon appears
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

const foodCount = (bps: number) => Math.min(6, Math.max(1, Math.ceil(Math.abs(bps) / 120)));

type Plan = {
  round: Round;
  t0: number; // performance.now() at start
  speed: number;
  start: Map<number, UV>;
  food: Map<number, UV[]>; // profit pellets each creature runs to
  drops: Map<number, number>; // pellets a losing creature drops
  meet: { a: UV; b: UV; egg: UV };
};

function plan(round: Round, byId: Map<number, AgentView>, nowMs: number, speed: number): Plan {
  const t = nowMs / 1000;
  const start = new Map<number, UV>();
  round.before.forEach((id, slot) => start.set(id, wander(slot, byId.get(id), t)));

  const food = new Map<number, UV[]>();
  const drops = new Map<number, number>();
  for (const id of round.before) {
    const bps = round.pnl.get(id) ?? 0;
    if (bps > 0) {
      const rand = rng(round.epoch.epochId * 977 + id * 131);
      let p = start.get(id)!;
      const pts: UV[] = [];
      for (let k = 0; k < foodCount(bps); k++) {
        const ang = rand() * Math.PI * 2;
        const step = 0.16 + rand() * 0.14;
        p = clampDisk([p[0] + Math.cos(ang) * step, p[1] + Math.sin(ang) * step * 1.5], 0.88);
        pts.push(p);
      }
      food.set(id, pts);
    } else if (bps < 0) drops.set(id, foodCount(bps));
  }

  const endOf = (id: number) => food.get(id)?.at(-1) ?? start.get(id)!;
  if (!round.parents) {
    // a newcomer lands roughly where the eliminated creature stood
    const land = clampDisk(lerpUV(endOf(round.eliminated), [0, 0.1], 0.3), 0.75);
    return { round, t0: nowMs, speed, start, food, drops, meet: { a: land, b: land, egg: land } };
  }
  const [pa, pb] = round.parents;
  const fa = endOf(pa);
  const fb = endOf(pb);
  const mid = clampDisk(lerpUV(lerpUV(fa, fb, 0.5), [0, -0.05], 0.6), 0.55);
  const left = fa[0] <= fb[0];
  return {
    round,
    t0: nowMs,
    speed,
    start,
    food,
    drops,
    meet: { a: [mid[0] + (left ? -0.3 : 0.3), mid[1] - 0.05], b: [mid[0] + (left ? 0.3 : -0.3), mid[1] - 0.05], egg: [mid[0], mid[1] + 0.22] },
  };
}

/** Queue the round's sounds on the audio clock, timed to the same phase maths the scene uses. */
function soundtrack(p: Plan) {
  const at = (ms: number) => ms / p.speed / 1000;
  const R = p.round;
  const busy = p.speed > 2; // fast-forward: only the headline beats
  if (R.epoch.triggerType === "crash") {
    sfx.thunder(at(260));
    if (!busy) sfx.thunder(at(520));
  } else if (R.epoch.triggerType === "rally") sfx.sunshine(at(120));
  else sfx.breeze(at(0));
  if (!busy) {
    for (const pts of p.food.values()) pts.forEach((_, j) => sfx.munch(at(B1 + ((j + 0.92) / pts.length) * PH.forage * 0.88)));
    if (p.drops.size) sfx.drop(at(B1 + 500));
  }
  sfx.out(at(B2 + 200));
  if (R.newcomer) {
    sfx.balloon(at(B3 + PH.mate * NEWCOMER_AT));
    sfx.land(at(B3 + PH.mate * (NEWCOMER_AT + 0.55)));
  } else {
    if (!busy) sfx.hearts(at(B3 + PH.mate * 0.38));
    sfx.hatch(at(B3 + PH.mate * 0.78));
  }
}

const MODE_TEXT: Record<string, { icon: string; label: string }> = {
  crash: { icon: "⛈", label: "Market crash" },
  rally: { icon: "☀️", label: "Market boom" },
  live: { icon: "🌤", label: "Normal day · real ETH price" },
};
const STEPS = ["Market moves", "Race for food", "Weakest leaves"];
const STEP_BABY = "Best two have a baby";
const STEP_NEWCOMER = "A newcomer flies in";

/** Static scenery (depends only on the stage size). */
function makeScenery(w: number, h: number) {
    const rand = rng(7);
    const stars = Array.from({ length: 46 }, () => ({ x: rand() * w, y: rand() * h * 0.45, r: 0.5 + rand() * 1.1, p: rand() * 6 }));
    const tufts = Array.from({ length: 34 }, () => {
      const ang = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * 0.93;
      return { u: Math.cos(ang) * d, v: Math.sin(ang) * d, s: 0.6 + rand() * 0.7, f: rand() };
    });
    const trees = [
      { u: -0.86, v: -0.42, s: 1.05 },
      { u: -0.5, v: -0.84, s: 0.85 },
      { u: 0.55, v: -0.8, s: 0.95 },
      { u: 0.9, v: -0.3, s: 0.8 },
    ];
    const rocks = [
      { u: 0.78, v: 0.52, s: 1 },
      { u: -0.82, v: 0.48, s: 0.8 },
    ];
    return { stars, tufts, trees, rocks };
  }
type Scenery = ReturnType<typeof makeScenery>;

export function Island({
  epochs,
  aliveIds,
  byId,
  hues,
  pending,
  fast,
  season,
  seasonStart,
  newcomerEvery,
}: {
  epochs: EpochView[];
  aliveIds: number[];
  byId: Map<number, AgentView>;
  hues: Map<number, number>;
  pending: Mode | null;
  fast: boolean;
  season: number;
  seasonStart: number;
  newcomerEvery: number;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 960, h: 560 });
  const [frame, setFrame] = useState<{ now: number; play: Plan | null }>({ now: 0, play: null });
  const latestId = epochs.length ? epochs[epochs.length - 1].epochId : 0;

  const live = useRef({ epochs, aliveIds, byId, fast, seasonStart });
  const queue = useRef<number[]>([]);
  const seen = useRef<number | null>(null);
  const playing = useRef<Plan | null>(null);
  const [soundOn, setSoundOn] = useState(false);

  useEffect(() => {
    setSoundOn(soundEnabled());
    // Audio may only start after a user gesture; any click or key on the page unlocks it.
    const onGesture = () => unlock();
    window.addEventListener("pointerdown", onGesture);
    window.addEventListener("keydown", onGesture);
    return () => {
      window.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
    };
  }, []);
  const toggleSound = () => {
    setSoundEnabled(!soundOn);
    setSoundOn(!soundOn);
  };

  useEffect(() => {
    live.current = { epochs, aliveIds, byId, fast, seasonStart };
    // First load: act out the latest round so a newcomer immediately sees how it works.
    if (seen.current === null) {
      seen.current = latestId;
      if (latestId) queue.current.push(latestId);
      return;
    }
    for (const e of epochs) if (e.epochId > seen.current) queue.current.push(e.epochId);
    seen.current = Math.max(seen.current, latestId);
  }, [epochs, aliveIds, byId, fast, latestId, seasonStart]);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    // While another tab is shown the island is display:none (0×0): keep the last real size.
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      if (width > 0 && height > 0) setSize({ w: width, h: height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const now = performance.now();
      let p = playing.current;
      if (p && (now - p.t0) * p.speed >= TOTAL) p = null;
      if (!p && queue.current.length) {
        const { epochs: es, aliveIds: ids, byId: m, fast: f, seasonStart: ss } = live.current;
        const id = queue.current[0];
        const round = roundOf(id, es, ids, m, ss);
        if (round) {
          queue.current.shift();
          const backlog = queue.current.length;
          p = plan(round, m, now, f || backlog > 0 ? Math.min(5, 2.6 + backlog * 0.6) : 1);
          soundtrack(p);
        } else if (!es.some((e) => e.epochId === id)) queue.current.shift();
      }
      playing.current = p;
      setFrame({ now, play: p });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const replay = () => {
    if (!playing.current && latestId) queue.current.push(latestId);
  };
  const scenery = useMemo(() => makeScenery(size.w, size.h), [size.w, size.h]);

  return (
    <Scene
      epochs={epochs}
      aliveIds={aliveIds}
      byId={byId}
      hues={hues}
      pending={pending}
      size={size}
      frame={frame}
      latestId={latestId}
      season={season}
      seasonStart={seasonStart}
      newcomerEvery={newcomerEvery}
      scenery={scenery}
      onReplay={replay}
      soundOn={soundOn}
      onToggleSound={toggleSound}
      wrapRef={wrap}
    />
  );
}

/**
 * Hook-free renderer for one animation frame. Kept separate from Island so that the
 * rules-of-hooks lint (which counts every code path in a function that calls hooks)
 * doesn't have to walk this branch-heavy scene code.
 */
function Scene({
  epochs,
  aliveIds,
  byId,
  hues,
  pending,
  size,
  frame,
  latestId,
  season,
  seasonStart,
  newcomerEvery,
  scenery,
  onReplay,
  soundOn,
  onToggleSound,
  wrapRef,
}: {
  epochs: EpochView[];
  aliveIds: number[];
  byId: Map<number, AgentView>;
  hues: Map<number, number>;
  pending: Mode | null;
  size: { w: number; h: number };
  frame: { now: number; play: Plan | null };
  latestId: number;
  season: number;
  seasonStart: number;
  newcomerEvery: number;
  scenery: Scenery;
  onReplay: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
  wrapRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { w, h } = size;
  const { now, play } = frame;
  const t = now / 1000;
  const e = play ? (now - play.t0) * play.speed : -1;
  const R = play?.round ?? null;

  // ── island geometry (a floating meadow seen at an angle)
  const cx = w / 2;
  const RX = Math.max(120, Math.min(w * 0.45, h * 1.05));
  const RY = RX * 0.34;
  const cy = Math.min(h * 0.6, h - RY - 46);
  const toXY = ([u, v]: UV): [number, number] => [cx + u * RX * 0.86, cy + v * RY * 0.86];
  const rMax = Math.max(16, Math.min(60, RX * 0.125, h * 0.11));
  const rMin = rMax * 0.55;
  const radius = (a: AgentView | undefined, v: number) => {
    const share = a ? (a.alive ? a.weight : 1500) / 10000 : 0.25;
    return (rMin + (rMax - rMin) * Math.sqrt(clamp01(share / 0.5))) * (0.8 + 0.2 * ((v + 1) / 2));
  };

  // ── where each creature is (pure function of time → also gives velocity)
  const after = R ? R.after : aliveIds;
  const slotAfter = (id: number) => Math.max(0, after.indexOf(id));
  function uvAt(id: number, tt: number, ee: number): UV {
    const a = byId.get(id);
    if (!play || ee >= TOTAL || ee < 0) return wander(slotAfter(id), a, tt);
    const P = play;
    const isChild = id === P.round.child;
    const S = P.start.get(id) ?? P.meet.egg;
    const pts = P.food.get(id) ?? [];
    const F = pts.at(-1) ?? S;
    let cur: UV;
    if (isChild) cur = P.meet.egg;
    else if (ee < B1) cur = S;
    else if (ee < B2) {
      if (!pts.length) cur = S;
      else {
        const q = clamp01((ee - B1) / (PH.forage * 0.88)) * pts.length;
        const seg = Math.min(pts.length - 1, Math.floor(q));
        const from = seg === 0 ? S : pts[seg - 1];
        cur = lerpUV(from, pts[seg], ease(q - seg));
      }
    } else if (ee < B3) cur = F;
    else {
      const pi = P.round.parents ? P.round.parents.indexOf(id) : -1;
      cur = pi < 0 ? F : lerpUV(F, pi === 0 ? P.meet.a : P.meet.b, ease((ee - B3) / (PH.mate * 0.38)));
    }
    if (ee < B4) return cur;
    return lerpUV(cur, wander(slotAfter(id), a, tt), ease((ee - B4) / PH.settle));
  }

  // ── which creatures are on stage
  const cast = R ? [...R.before, R.child] : aliveIds;
  const phase = !play ? (pending ? 0 : -1) : e < B1 ? 0 : e < B2 ? 1 : e < B3 ? 2 : e < TOTAL ? 3 : -1;
  const weatherMode: string | null = play ? R!.epoch.triggerType : pending;
  const weatherK = play ? (e < B2 ? 1 : 1 - clamp01((e - B2) / 900)) : pending ? 1 : 0;

  type Sprite = {
    id: number;
    x: number;
    y: number;
    r: number;
    hue: number;
    mood: Mood;
    look: UV;
    squash: number;
    lift: number;
    alpha: number;
    scale: number;
    newborn: boolean;
    bigLoss: boolean;
    shake: number;
    chip: { text: string; color: string } | null;
    rank: string | null;
    out: number; // 0..1 elimination progress
  };

  const sprites: Sprite[] = [];
  for (const id of cast) {
    const a = byId.get(id);
    if (!a) continue;
    const isChild = !!R && id === R.child;
    const isOut = !!R && id === R.eliminated;
    if (isChild && e < B3 + PH.mate * (R.newcomer ? NEWCOMER_AT : 0.78)) continue; // in the egg / still in the sky
    if (isOut && e > B3 + 400) continue; // gone

    const [u, v] = uvAt(id, t, e);
    const [u0, v0] = uvAt(id, t - 0.05, e - 50 * (play?.speed ?? 1));
    const [x, y] = toXY([u, v]);
    const [x0, y0] = toXY([u0, v0]);
    const spd = Math.hypot(x - x0, y - y0) / 0.05; // px/s
    let r = radius(a, v);
    const pace = Math.abs(a.momentumBias) / 100;
    const hopHz = 1.3 + pace * 1.7;
    const amp = r * Math.min(0.42, 0.05 + spd / 380);
    const ph = (t * hopHz + a.id * 0.37) % 1;
    let lift = Math.sin(ph * Math.PI) * amp;
    let squash = ph < 0.12 ? 1 + 0.16 * (1 - ph / 0.12) * Math.min(1, spd / 60 + 0.3) : 1 - Math.sin(ph * Math.PI) * 0.05;

    const bps = R ? (R.pnl.get(id) ?? 0) : a.lastEpochPnlBps;
    let mood: Mood = moodOf(bps);
    let look: UV = [Math.max(-1, Math.min(1, (x - x0) / 3)), 0];
    let alpha = 1;
    let scale = 1;
    let shake = 0;
    let out = 0;
    let chip: Sprite["chip"] = null;
    let rank: string | null = null;

    if (R && play) {
      if (e < B1) {
        mood = weatherMode === "crash" ? "shocked" : weatherMode === "rally" ? "happy" : "neutral";
        look = [0, -1];
        lift = Math.abs(Math.sin(t * 9 + a.id)) * r * (weatherMode === "rally" ? 0.3 : 0.06);
      } else {
        if (e >= B1 + 500 && e < B3) chip = { text: pct(bps), color: bps > 0 ? C.pos : bps < 0 ? C.neg : C.muted };
        if (e >= B2 - 250 && e < TOTAL - 300) {
          const k = R.ranked.indexOf(id);
          rank = k === R.ranked.length - 1 ? "WORST" : R.newcomer ? null : k === 0 ? "BEST" : k === 1 ? "2ND" : k >= 0 ? `${k + 1}RD` : null;
        }
        if (e < B2 && bps < 0) shake = Math.sin(t * 40) * r * 0.05;
      }
      if (isOut && e >= B2) {
        out = clamp01((e - B2 - 300) / (PH.out - 300));
        mood = out > 0.15 ? "dead" : "stressed";
        lift = out * r * 3.2;
        alpha = 1 - clamp01((out - 0.45) / 0.55);
        squash = 1;
      }
      if (e >= B3 && R.parents?.includes(id)) {
        mood = "happy";
        const egg = toXY(play.meet.egg);
        look = [Math.sign(egg[0] - x) * 0.8, 0.4];
      }
      if (isChild && R.newcomer) {
        // floats down under a balloon, then hops off
        const p = clamp01((e - (B3 + PH.mate * NEWCOMER_AT)) / (PH.mate * 0.55));
        if (p < 1) {
          lift = (1 - easeOut(p)) * (y + 60);
          squash = 1;
          look = [0, 1];
        }
        mood = p < 1 ? "shocked" : "happy";
      } else if (isChild) {
        const k = (e - (B3 + PH.mate * 0.78)) / 700;
        scale = Math.max(0.05, easeOutBack(k));
        mood = "happy";
        if (k < 1) lift = 0;
      }
      if (!isOut && e >= B2 && e < B3) look = (() => {
        const o = sprites.find((s) => s.id === R.eliminated);
        return o ? [Math.sign(o.x - x) * 0.9, -0.2] : look;
      })();
    } else if (pending) {
      mood = pending === "crash" ? "shocked" : pending === "rally" ? "happy" : mood;
      look = [0, -1];
    }
    if (isOut) r = Math.max(r, rMin);

    sprites.push({
      id,
      x: x + shake,
      y,
      r,
      hue: hues.get(id) ?? 200,
      mood,
      look,
      squash,
      lift,
      alpha,
      scale,
      newborn: isChild || (!R && a.bornEpoch === latestId && latestId > 0),
      bigLoss: bps <= -300 && mood !== "dead",
      shake,
      chip: chip ?? (!R && a.alive ? { text: pct(a.lastEpochPnlBps), color: a.lastEpochPnlBps > 0 ? C.pos : a.lastEpochPnlBps < 0 ? C.neg : C.muted } : null),
      rank,
      out,
    });
  }
  sprites.sort((p, q) => p.y - q.y);


  // ── narration
  const name = (id: number) => nick(id, byId);
  const latestEpoch = epochs.at(-1) ?? null;
  let headline: string;
  let sentence: string;
  if (R && play) {
    const m = MODE_TEXT[R.epoch.triggerType] ?? MODE_TEXT.live;
    headline = `Round ${R.epoch.epochId - seasonStart} · ${m.icon} ${m.label} · ETH ${pct(R.epoch.priceDeltaBps)}`;
    const best = R.ranked[0];
    const losers = R.before.filter((id) => (R.pnl.get(id) ?? 0) < 0);
    if (phase === 0)
      sentence =
        R.epoch.triggerType === "crash"
          ? `The market crashed: ETH ${pct(R.epoch.priceDeltaBps)}. Each creature has its own strategy, so each one reacts differently.`
          : R.epoch.triggerType === "rally"
            ? `The market jumped: ETH ${pct(R.epoch.priceDeltaBps)}. Each creature has its own strategy, so each one reacts differently.`
            : `The real ETH price moved ${pct(R.epoch.priceDeltaBps, 2)} since last round. Each creature reacts with its own strategy.`;
    else if (phase === 1) {
      const top = R.pnl.get(best) ?? 0;
      if (top <= 0)
        sentence = `Food = profit, and nobody found any: ${losers.length === R.before.length ? "every creature lost money" : "no creature made money"} this round. ${name(best)} lost the least (${pct(top)}).`;
      else
        sentence = `Food = profit. ${name(best)} earned the most (${pct(top)}).${
          losers.length ? ` ${losers.length === 1 ? name(losers[0]) : `${losers.length} creatures`} lost money and dropped food.` : " Everyone made a profit this time."
        }`;
    } else if (phase === 2) {
      const worst = R.pnl.get(R.eliminated) ?? 0;
      const tied = R.before.filter((id) => id !== R.eliminated && R.pnl.get(id) === worst).length > 0;
      sentence = tied
        ? `It's a tie at ${pct(worst)}, so the all-time record decides: ${name(R.eliminated)} has the weakest record and leaves the island.`
        : `${name(R.eliminated)} had the worst result (${pct(worst)}), so it has to leave the island.`;
    } else if (!R.parents) {
      sentence = `Every ${ordinal(newcomerEvery)} round a newcomer arrives instead of a baby: ${name(R.child)} flies in with brand-new random genes, so the island keeps getting fresh ideas.`;
    } else {
      const [a, b] = R.parents;
      const tied = R.before.some((id) => id !== a && id !== b && R.pnl.get(id) === R.pnl.get(b));
      sentence = `The ${tied ? "two strongest" : "two best"}, ${name(a)} and ${name(b)}, have a baby: ${name(R.child)}. It mixes their strategies, plus a small random mutation.`;
    }
  } else if (pending) {
    const m = MODE_TEXT[pending];
    headline = `Round ${(latestEpoch?.epochId ?? seasonStart) - seasonStart + 1} · ${m.icon} ${m.label}`;
    sentence = "Writing this round to the Monad blockchain…";
  } else if (latestEpoch) {
    const child = byId.get(latestEpoch.spawnedAgentId);
    headline = `Round ${latestEpoch.epochId - seasonStart} done · waiting for the next market move`;
    sentence = latestEpoch.newcomer
      ? `Last round ${name(latestEpoch.eliminatedAgentId)} left and newcomer ${name(latestEpoch.spawnedAgentId)} flew in. Pick a market move on the right to play the next round →`
      : `Last round ${name(latestEpoch.eliminatedAgentId)} left and ${name(latestEpoch.spawnedAgentId)} was born${
          child ? ` to ${name(child.parentA)} & ${name(child.parentB)}` : ""
        }. Pick a market move on the right to play the next round →`;
  } else {
    headline = `Season ${season} · 4 founding creatures`;
    sentence =
      season > 1
        ? "A fresh start: the 4 original creatures are back on the island. Pick a market move on the right to play the first round →"
        : "Pick a market move on the right to play the first round →";
  }

  // ── drawing helpers
  const island = (
    <g>
      <ellipse cx={cx} cy={cy + RY * 0.9 + 40} rx={RX * 0.9} ry={RY * 0.38} fill="#000" opacity={0.45} />
      {/* cliff */}
      <path
        d={`M${cx - RX},${cy} A${RX},${RY} 0 0 0 ${cx + RX},${cy} L${cx + RX * 0.93},${cy + 34} A${RX * 0.93},${RY * 0.98} 0 0 1 ${cx - RX * 0.93},${cy + 34} Z`}
        fill="url(#cliff)"
      />
      <ellipse cx={cx} cy={cy} rx={RX} ry={RY} fill="url(#grass)" />
      <ellipse cx={cx} cy={cy} rx={RX} ry={RY} fill="none" stroke="#a6e58a" strokeOpacity={0.25} strokeWidth={2} />
      {/* pond */}
      <ellipse cx={cx + RX * 0.42} cy={cy + RY * 0.12} rx={RX * 0.1} ry={RY * 0.17} fill="#3d8fb8" opacity={0.75} />
      <ellipse cx={cx + RX * 0.4} cy={cy + RY * 0.06} rx={RX * 0.05} ry={RY * 0.05} fill="#9fdcff" opacity={0.35} />
      {scenery.tufts.map((g, i) => {
        const [x, y] = toXY([g.u, g.v]);
        const s = 5 * g.s;
        return (
          <path
            key={i}
            d={`M${x - s},${y} q${s * 0.3},${-s * 1.4} ${s * 0.5},${-s * 1.8} M${x},${y} q0,${-s * 1.6} ${s * 0.2},${-s * 2.1} M${x + s},${y} q${-s * 0.3},${-s * 1.3} ${-s * 0.4},${-s * 1.7}`}
            stroke={g.f > 0.5 ? "#2f7a3a" : "#3b8f44"}
            strokeWidth={1.4}
            fill="none"
            strokeLinecap="round"
          />
        );
      })}
      {scenery.rocks.map((k, i) => {
        const [x, y] = toXY([k.u, k.v]);
        return <ellipse key={i} cx={x} cy={y - 5 * k.s} rx={13 * k.s} ry={8 * k.s} fill="#6b7280" stroke="#4b5563" />;
      })}
    </g>
  );

  const trees = scenery.trees.map((tr, i) => {
    const [x, y] = toXY([tr.u, tr.v]);
    const s = tr.s * Math.max(0.7, rMax / 40);
    const sway = Math.sin(t * 0.8 + i) * 2;
    return (
      <g key={`tree${i}`} transform={`translate(${x},${y})`}>
        <ellipse cx={0} cy={0} rx={16 * s} ry={5 * s} fill="#000" opacity={0.25} />
        <rect x={-4 * s} y={-30 * s} width={8 * s} height={30 * s} rx={3 * s} fill="#7a5233" />
        <circle cx={sway} cy={-44 * s} r={22 * s} fill="#2e7d3c" />
        <circle cx={-12 * s + sway} cy={-36 * s} r={14 * s} fill="#35914a" />
        <circle cx={12 * s + sway} cy={-38 * s} r={15 * s} fill="#2a7236" />
        <circle cx={-5 * s + sway} cy={-52 * s} r={8 * s} fill="#4fb062" opacity={0.6} />
      </g>
    );
  });

  // food pellets (profit) and dropped pellets (loss)
  const pellets: React.ReactNode[] = [];
  if (play && R && e >= 0 && e < B2 + 200) {
    let gi = 0;
    for (const id of R.before) {
      const pts = play.food.get(id) ?? [];
      const q = e < B1 ? 0 : clamp01((e - B1) / (PH.forage * 0.88)) * pts.length;
      pts.forEach((p, j) => {
        const idx = gi++;
        if (q >= j + 0.92) return; // eaten
        const [x, y] = toXY(p);
        const fallStart = 250 + idx * 55;
        const k = easeOut((e - fallStart) / 520);
        if (e < fallStart) return;
        const yy = y - (1 - k) * (y + 30);
        pellets.push(
          <g key={`f${id}-${j}`} transform={`translate(${x},${yy})`}>
            <ellipse cx={0} cy={(1 - k) * (y + 30)} rx={6 * k} ry={2 * k} fill="#000" opacity={0.25} />
            <circle cx={0} cy={-5} r={5.5} fill={C.food} stroke={C.foodDark} strokeWidth={1} />
            <path d="M0,-10.5 q3,-4 6,-3" stroke="#3b8f44" strokeWidth={1.6} fill="none" strokeLinecap="round" />
            <circle cx={-1.8} cy={-6.8} r={1.4} fill="#fff" opacity={0.7} />
          </g>,
        );
      });
      const n = play.drops.get(id) ?? 0;
      if (n && e >= B1 + 200) {
        const s = sprites.find((sp) => sp.id === id);
        if (!s) continue;
        const rand = rng(R.epoch.epochId * 31 + id);
        for (let k = 0; k < n; k++) {
          const ang = -Math.PI / 2 + (rand() - 0.5) * 2.6;
          const p = clamp01((e - B1 - 200 - k * 170) / 1000);
          if (p <= 0 || p >= 1) continue;
          const d = 30 + rand() * 40;
          const x = s.x + Math.cos(ang) * d * easeOut(p);
          const y = s.y - s.r - s.lift + Math.sin(ang) * d * easeOut(p) + 80 * p * p;
          pellets.push(<circle key={`d${id}-${k}`} cx={x} cy={y} r={4.5} fill={C.food} stroke={C.foodDark} opacity={1 - p} />);
        }
      }
    }
  }

  // weather
  const weather: React.ReactNode[] = [];
  if (weatherMode && weatherK > 0) {
    if (weatherMode === "crash") {
      weather.push(<rect key="tint" x={0} y={0} width={w} height={h} fill="#ff3b5c" opacity={0.07 * weatherK} />);
      for (let i = 0; i < 5; i++) {
        const x = ((i * 0.23 + 0.05 + t * 0.01) % 1.1) * w;
        weather.push(
          <g key={`c${i}`} opacity={0.85 * weatherK} transform={`translate(${x},${46 + (i % 2) * 22})`}>
            <ellipse cx={0} cy={0} rx={60} ry={20} fill="#3a3f4b" />
            <ellipse cx={-30} cy={6} rx={38} ry={16} fill="#2c313b" />
            <ellipse cx={34} cy={5} rx={40} ry={15} fill="#323743" />
          </g>,
        );
      }
      for (let i = 0; i < 70; i++) {
        const x = (i * 97.31) % w;
        const y = (t * 520 + i * 53.7) % (cy + RY);
        weather.push(<line key={`r${i}`} x1={x} y1={y} x2={x - 3} y2={y + 13} stroke="#9fb4d8" strokeOpacity={0.45 * weatherK} strokeWidth={1.2} />);
      }
      const flash = play ? Math.max(0, 1 - Math.abs(e - 260) / 120) + Math.max(0, 1 - Math.abs(e - 520) / 80) * 0.7 : 0;
      if (flash > 0) {
        weather.push(<rect key="flash" x={0} y={0} width={w} height={h} fill="#fff" opacity={0.22 * flash} />);
        weather.push(
          <path
            key="bolt"
            d={`M${w * 0.32},60 l-18,46 h16 l-24,58 l46,-70 h-18 l18,-34 z`}
            fill="#fff6b0"
            opacity={flash}
          />,
        );
      }
    } else if (weatherMode === "rally") {
      weather.push(<rect key="tint" x={0} y={0} width={w} height={h} fill="#ffc94a" opacity={0.06 * weatherK} />);
      const sx = w * 0.84;
      const sy = 64;
      weather.push(
        <g key="sun" opacity={weatherK} transform={`translate(${sx},${sy})`}>
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2 + t * 0.4;
            return <line key={i} x1={Math.cos(a) * 36} y1={Math.sin(a) * 36} x2={Math.cos(a) * 52} y2={Math.sin(a) * 52} stroke="#ffd76a" strokeWidth={4} strokeLinecap="round" />;
          })}
          <circle r={28} fill="#ffcf4a" />
          <circle r={28} fill="none" stroke="#fff3c4" strokeOpacity={0.6} strokeWidth={2} />
        </g>,
      );
      for (let i = 0; i < 24; i++) {
        const x = (i * 131.7) % w;
        const y = h - ((t * 60 + i * 41) % (h * 0.9));
        weather.push(<circle key={`s${i}`} cx={x} cy={y} r={1.8} fill="#ffe28a" opacity={0.6 * weatherK} />);
      }
    } else {
      for (let i = 0; i < 3; i++) {
        const x = ((i * 0.37 + t * 0.012) % 1.2) * w - 60;
        weather.push(
          <g key={`lc${i}`} opacity={0.5 * weatherK} transform={`translate(${x},${50 + i * 18})`}>
            <ellipse cx={0} cy={0} rx={48} ry={15} fill="#cfd8e6" />
            <ellipse cx={-24} cy={5} rx={30} ry={12} fill="#b9c4d6" />
          </g>,
        );
      }
    }
  }

  // hearts + egg (mating)
  const romance: React.ReactNode[] = [];
  if (play && R && R.parents && e >= B3 && e < B4 + 200) {
    const k = (e - B3) / PH.mate;
    const [ex, ey] = toXY(play.meet.egg);
    for (let j = 0; j < 6; j++) {
      const p = (k - 0.28 - j * 0.07) / 0.35;
      if (p <= 0 || p >= 1) continue;
      romance.push(<path key={`h${j}`} d={heart(ex + Math.sin(p * 6 + j) * 14 + (j - 2.5) * 7, ey - 60 - p * 70, 7 + (j % 3) * 2)} fill={C.heart} opacity={1 - p} />);
    }
    if (k >= 0.42 && k < 0.86) {
      const pop = easeOutBack((k - 0.42) / 0.08);
      const wob = k > 0.55 ? Math.sin(e / 45) * 9 * clamp01((k - 0.55) / 0.15) : 0;
      const hA = hues.get(R.parents[0]) ?? 200;
      const hB = hues.get(R.parents[1]) ?? 200;
      const cracked = k > 0.7;
      const er = rMin * 0.62 * pop;
      romance.push(
        <g key="egg" transform={`translate(${ex},${ey}) rotate(${wob}) scale(${k > 0.78 ? 1 - (k - 0.78) / 0.08 : 1})`}>
          <ellipse cx={0} cy={0} rx={er * 0.9} ry={er * 0.3} fill="#000" opacity={0.25} />
          <ellipse cx={0} cy={-er * 1.05} rx={er * 0.82} ry={er * 1.05} fill="#fbf6ea" stroke="#d9cfb8" />
          <circle cx={-er * 0.3} cy={-er * 1.3} r={er * 0.16} fill={`hsl(${hA} 65% 62%)`} />
          <circle cx={er * 0.32} cy={-er * 0.8} r={er * 0.2} fill={`hsl(${hB} 65% 62%)`} />
          <circle cx={-er * 0.15} cy={-er * 0.55} r={er * 0.11} fill={`hsl(${hB} 65% 62%)`} />
          {cracked && (
            <path
              d={`M${-er * 0.8},${-er * 1.05} l${er * 0.3},${-er * 0.2} l${er * 0.25},${er * 0.22} l${er * 0.3},${-er * 0.25} l${er * 0.28},${er * 0.2} l${er * 0.3},${-er * 0.18}`}
              stroke="#8a7a5c"
              strokeWidth={1.6}
              fill="none"
            />
          )}
        </g>,
      );
    }
    if (k >= 0.78 && k < 1) {
      const p = (k - 0.78) / 0.22;
      romance.push(<circle key="burst" cx={ex} cy={ey - rMin} r={rMin * (0.8 + p * 2.2)} fill="none" stroke="#fff3b0" strokeWidth={3 * (1 - p)} opacity={1 - p} />);
    }
  }

  if (play && R && R.newcomer && e >= B3 + PH.mate * NEWCOMER_AT && e < TOTAL) {
    const s = sprites.find((sp) => sp.id === R.child);
    if (s) {
      const landedAt = B3 + PH.mate * (NEWCOMER_AT + 0.55);
      const away = clamp01((e - landedAt) / 1400);
      const bodyTop = s.y - s.r * 2 - s.lift;
      const bx = s.x + away * 60;
      const by = bodyTop - s.r * 1.5 - away * 180;
      const br = s.r * 0.95;
      const hue = hues.get(R.child) ?? 40;
      romance.push(
        <g key="balloon" opacity={1 - away}>
          {away === 0 && (
            <>
              <line x1={bx - br * 0.55} y1={by + br * 0.85} x2={s.x - s.r * 0.6} y2={bodyTop + s.r * 0.3} stroke="#d6c7a1" strokeWidth={1.4} />
              <line x1={bx + br * 0.55} y1={by + br * 0.85} x2={s.x + s.r * 0.6} y2={bodyTop + s.r * 0.3} stroke="#d6c7a1" strokeWidth={1.4} />
            </>
          )}
          <ellipse cx={bx} cy={by} rx={br} ry={br * 1.12} fill={`hsl(${(hue + 180) % 360} 75% 62%)`} />
          <path d={`M${bx - br * 0.35},${by - br * 1.08} Q${bx - br * 0.55},${by} ${bx - br * 0.3},${by + br * 1.05}`} stroke="#fff" strokeOpacity={0.35} strokeWidth={3} fill="none" />
          <path d={`M${bx + br * 0.4},${by - br * 1.05} Q${bx + br * 0.2},${by} ${bx + br * 0.45},${by + br * 1.0}`} stroke="#000" strokeOpacity={0.15} strokeWidth={3} fill="none" />
        </g>,
      );
    }
  }

  const stepIdx = phase;
  const nextNewcomer = newcomerEvery > 0 && (latestId - seasonStart + 1) % newcomerEvery === 0;
  const steps = [...STEPS, (R ? R.newcomer : nextNewcomer) ? STEP_NEWCOMER : STEP_BABY];

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={wrapRef} className="relative min-h-0 flex-1 overflow-hidden" style={{ background: "radial-gradient(120% 90% at 50% 0%, #17233a 0%, #0e1420 55%, #0b0d10 100%)" }}>
        <svg width={w} height={h} className="absolute inset-0 block" role="img" aria-label="Creature island simulation">
          <defs>
            <radialGradient id="grass" cx="50%" cy="38%" r="70%">
              <stop offset="0%" stopColor="#7fd06a" />
              <stop offset="70%" stopColor="#58b04f" />
              <stop offset="100%" stopColor="#3f8f3f" />
            </radialGradient>
            <linearGradient id="cliff" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#8a5a36" />
              <stop offset="100%" stopColor="#4a2f1d" />
            </linearGradient>
          </defs>

          {scenery.stars.map((s, i) => (
            <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#cdd6f4" opacity={0.25 + 0.25 * Math.sin(t * 1.3 + s.p)} />
          ))}

          {island}
          {trees}
          {pellets.length > 0 && <g>{pellets}</g>}

          {sprites.map((s) => {
            const col = bodyColors(s.hue, s.mood);
            const a = byId.get(s.id)!;
            const isOut = !!R && s.id === R.eliminated;
            return (
              <g key={s.id} opacity={s.alpha}>
                {!isOut || s.out < 0.2 ? <ellipse cx={s.x} cy={s.y} rx={s.r * 0.85 * Math.max(0.25, 1 - s.lift / (s.r * 6))} ry={s.r * 0.22} fill="#000" opacity={0.28} /> : null}
                <g transform={`translate(${s.x},${s.y - s.r * 0.95 * Math.sqrt(s.squash) - s.lift}) scale(${s.scale})`}>
                  {isOut && s.out > 0.15 && <ellipse cx={0} cy={-s.r * 1.45} rx={s.r * 0.6} ry={s.r * 0.15} fill="none" stroke="#e5e7eb" strokeWidth={2} opacity={0.7} />}
                  <CreatureBody
                    r={s.r}
                    hue={s.hue}
                    dna={a}
                    mood={s.mood}
                    t={t}
                    seed={s.id}
                    look={s.look}
                    squash={s.squash}
                    newborn={s.newborn}
                    bigLoss={s.bigLoss}
                    shield={!isOut}
                  />
                </g>
                {/* rain cloud over a creature that is losing money */}
                {R && play && e >= B1 && e < B2 && (R.pnl.get(s.id) ?? 0) < 0 && (
                  <g transform={`translate(${s.x},${s.y - s.r * 2.9 - s.lift})`} opacity={clamp01((e - B1) / 300)}>
                    <ellipse cx={0} cy={0} rx={s.r * 0.8} ry={s.r * 0.28} fill="#4b5263" />
                    <ellipse cx={-s.r * 0.35} cy={-s.r * 0.12} rx={s.r * 0.4} ry={s.r * 0.25} fill="#596173" />
                    {[0, 1, 2].map((k) => {
                      const yy = ((t * 90 + k * 13) % 24) + s.r * 0.25;
                      return <line key={k} x1={(k - 1) * s.r * 0.35} y1={yy} x2={(k - 1) * s.r * 0.35 - 2} y2={yy + 7} stroke="#9fc3ff" strokeWidth={1.5} />;
                    })}
                  </g>
                )}
                {/* labels */}
                {(() => {
                  const top = s.y - s.r * 2.45 - s.lift;
                  const items: React.ReactNode[] = [];
                  if (s.rank) {
                    const best = s.rank === "BEST" || s.rank === "2ND";
                    const worst = s.rank === "WORST";
                    items.push(
                      <g key="rank" transform={`translate(${s.x},${top - 22})`}>
                        <rect x={-26} y={-10} width={52} height={17} rx={8.5} fill={worst ? C.neg : best ? "#ffd76a" : "#2a303b"} />
                        <text x={0} y={3} textAnchor="middle" fontSize={10.5} fontWeight={800} fill={worst || best ? "#14161c" : C.ink} className="num">
                          {s.rank}
                        </text>
                      </g>,
                    );
                  }
                  if (s.chip && !(isOut && s.out > 0.5)) {
                    items.push(
                      <text key="chip" x={s.x} y={top} textAnchor="middle" fontSize={13} fontWeight={700} fill={s.chip.color} className="num" stroke="#0b0d10" strokeWidth={3} paintOrder="stroke">
                        {s.chip.text}
                      </text>,
                    );
                  }
                  if (isOut && s.out > 0.1)
                    items.push(
                      <text key="out" x={s.x} y={s.y + 18} textAnchor="middle" fontSize={12} fontWeight={800} fill={C.neg} stroke="#0b0d10" strokeWidth={3} paintOrder="stroke">
                        ✕ OUT
                      </text>,
                    );
                  const arrived = a.origin === 2;
                  if (s.newborn && (!R || (R.newcomer ? e >= B3 + PH.mate * (NEWCOMER_AT + 0.55) : e > B3 + PH.mate * 0.82)))
                    items.push(
                      <text key="new" x={s.x} y={top - (s.rank ? 40 : 18)} textAnchor="middle" fontSize={11} fontWeight={800} fill="#fff3b0" stroke="#0b0d10" strokeWidth={3} paintOrder="stroke">
                        {arrived ? "✦ NEWCOMER" : "✦ NEWBORN"}
                      </text>,
                    );
                  return items;
                })()}
                <text
                  x={s.x}
                  y={s.y + (isOut && s.out > 0.1 ? 32 : 17)}
                  textAnchor="middle"
                  fontSize={12.5}
                  fontWeight={700}
                  fill={col.name}
                  stroke="#0b0d10"
                  strokeWidth={3}
                  paintOrder="stroke"
                  opacity={s.alpha}
                >
                  {nick(s.id, byId)}
                </text>
              </g>
            );
          })}

          {romance}
          {weather}
        </svg>

        {/* headline */}
        <div className="pointer-events-none absolute top-3 left-4 flex items-center gap-2 rounded-full bg-black/45 px-3.5 py-1.5 text-[14px] font-semibold text-ink backdrop-blur-sm">
          {pending && !play && <Loader2 className="h-3.5 w-3.5 animate-spin text-pos" />}
          <span className="truncate">{headline}</span>
          {play && play.speed > 1 && <span className="num rounded-full bg-ink/15 px-2 text-[10.5px]">⏩ {play.speed.toFixed(1)}×</span>}
        </div>
        <div className="absolute top-3 right-4 flex items-center gap-1.5">
          <button
            onClick={onToggleSound}
            aria-label={soundOn ? "Mute sound effects" : "Turn sound effects on"}
            title={soundOn ? "Sound on" : "Sound off"}
            className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-black/45 text-muted backdrop-blur-sm transition-colors hover:text-ink"
          >
            {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>
          <button
            onClick={onReplay}
            disabled={!!play || !latestId}
            className="flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-[12px] text-muted backdrop-blur-sm transition-colors hover:text-ink disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Replay last round
          </button>
        </div>
      </div>

      {/* story bar: the four steps of every round + one plain sentence */}
      <div className="shrink-0 border-t border-line bg-panel px-4 py-2.5">
        <div className="flex items-center gap-1.5">
          {steps.map((s, i) => (
            <div
              key={s}
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold transition-colors ${
                i === stepIdx ? "bg-pos text-carbon" : i < stepIdx ? "bg-pos/15 text-pos" : "bg-raise text-dim"
              }`}
            >
              <span className="num">{i + 1}</span> {s}
            </div>
          ))}
        </div>
        <p className="mt-1.5 truncate text-[14.5px] leading-snug text-ink">{sentence}</p>
      </div>
    </div>
  );
}
