import type { AgentView, EpochView } from "@/lib/types";

/**
 * Shared creature renderer (arena + card avatars). Every visual trait is derived from
 * on-chain data only:
 *   hue        ← replayed chain history per season: distinct among the 4 alive
 *   body/face  ← last-epoch PnL (happy & vivid on gains, dull & worried on losses)
 *   crest      ← riskBps            (AGGRESSION: more, taller spikes)
 *   hop/trail  ← |momentumBias|     (PACE)
 *   bubble     ← stopLossBps        (SHIELD: tighter stop = stronger bubble)
 */

export type Mood = "happy" | "neutral" | "stressed" | "shocked" | "dead";

const FOUNDER_HUES: Record<string, number> = { "APEX-TREND": 28, "IRON-SHIELD": 200, "HYPER-LEVER": 330, "CONTRA-PULSE": 262 };
const PALETTE = [28, 52, 95, 175, 200, 228, 262, 298, 330];

const hueDist = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};
const circMean = (a: number, b: number) => {
  const ra = (a * Math.PI) / 180;
  const rb = (b * Math.PI) / 180;
  return ((Math.atan2(Math.sin(ra) + Math.sin(rb), Math.cos(ra) + Math.cos(rb)) * 180) / Math.PI + 360) % 360;
};

/**
 * Deterministic creature colors from chain history, season by season. Founders always get
 * their signature hue; replaying the season's rounds in order, each newcomer or child takes
 * the palette hue farthest from the 3 survivors (so the 4 alive creatures always look
 * distinct), a child breaking ties toward its parents' blended hue (family resemblance).
 */
export function speciesHues(agents: AgentView[], epochs: EpochView[]): Map<number, number> {
  const byId = new Map(agents.map((a) => [a.id, a]));
  const hue = new Map<number, number>();
  const seasons = [...new Set(agents.map((a) => a.season))].sort((x, y) => x - y);
  for (const season of seasons) {
    const alive = new Set<number>();
    for (const a of agents) {
      if (a.season === season && a.origin === 0) {
        hue.set(a.id, FOUNDER_HUES[a.name] ?? PALETTE[a.id % PALETTE.length]);
        alive.add(a.id);
      }
    }
    for (const e of epochs.filter((x) => x.season === season).sort((x, y) => x.epochId - y.epochId)) {
      alive.delete(e.eliminatedAgentId);
      const child = byId.get(e.spawnedAgentId);
      if (!child) continue;
      const others = [...alive].map((id) => hue.get(id) ?? 0);
      const target = child.origin === 1 ? circMean(hue.get(child.parentA) ?? 0, hue.get(child.parentB) ?? 0) : (child.id * 137) % 360;
      let best = PALETTE[0];
      let bestScore = -Infinity;
      for (const p of PALETTE) {
        const spread = others.length ? Math.min(...others.map((o) => hueDist(p, o))) : 180;
        const score = spread * 1000 - hueDist(p, target);
        if (score > bestScore) {
          bestScore = score;
          best = p;
        }
      }
      hue.set(child.id, best);
      alive.add(child.id);
    }
  }
  for (const a of agents) if (!hue.has(a.id)) hue.set(a.id, PALETTE[a.id % PALETTE.length]);
  return hue;
}

export function moodOf(lastEpochPnlBps: number): Mood {
  if (lastEpochPnlBps >= 30) return "happy";
  if (lastEpochPnlBps <= -30) return "stressed";
  return "neutral";
}

/** 1–99 ratings shown on cards (pure functions of DNA). */
export const ratings = (a: Pick<AgentView, "riskBps" | "momentumBias" | "stopLossBps">) => ({
  aggression: Math.round(((a.riskBps - 500) / 4500) * 98) + 1,
  pace: Math.round((Math.abs(a.momentumBias) / 100) * 98) + 1,
  shield: Math.round(((2500 - a.stopLossBps) / 2300) * 98) + 1,
});

export function bodyColors(hue: number, mood: Mood) {
  const sat = mood === "happy" ? 72 : mood === "stressed" ? 28 : mood === "dead" ? 6 : 58;
  const light = mood === "happy" ? 67 : mood === "stressed" ? 54 : mood === "dead" ? 46 : 63;
  return {
    body: `hsl(${hue} ${sat}% ${light}%)`,
    belly: `hsl(${hue} ${Math.min(90, sat + 12)}% ${Math.min(88, light + 18)}%)`,
    crest: `hsl(${hue} ${Math.min(85, sat + 10)}% ${light - 16}%)`,
    dark: `hsl(${hue} ${Math.max(10, sat - 15)}% 24%)`,
    name: `hsl(${hue} 70% 76%)`,
  };
}

const f = (n: number) => n.toFixed(1);

function blobPath(pts: [number, number][]) {
  const n = pts.length;
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
  }
  return `${d}Z`;
}

function star(cx: number, cy: number, s: number) {
  const k = s * 0.28;
  return `M${f(cx)},${f(cy - s)}Q${f(cx + k)},${f(cy - k)} ${f(cx + s)},${f(cy)}Q${f(cx + k)},${f(cy + k)} ${f(cx)},${f(cy + s)}Q${f(cx - k)},${f(cy + k)} ${f(cx - s)},${f(cy)}Q${f(cx - k)},${f(cy - k)} ${f(cx)},${f(cy - s)}Z`;
}

export type CreatureProps = {
  r: number;
  hue: number;
  dna: Pick<AgentView, "riskBps" | "momentumBias" | "stopLossBps">;
  mood: Mood;
  t?: number; // seconds, drives idle wobble / blink / sparkles
  seed?: number;
  look?: [number, number]; // -1..1 pupil direction
  squash?: number; // >1 = squashed (landing), <1 = stretched (jumping)
  newborn?: boolean;
  bigLoss?: boolean;
  shield?: boolean; // draw the stop-loss bubble
};

/** A creature centred on (0,0) with body radius r. */
export function CreatureBody({ r, hue, dna, mood, t = 0, seed = 0, look = [0, 0], squash = 1, newborn, bigLoss, shield = true }: CreatureProps) {
  const col = bodyColors(hue, mood);
  const risk = dna.riskBps / 5000; // 0.1..1
  const guard = (2500 - dna.stopLossBps) / 2300; // 0..1, tighter stop = stronger
  const sx = 1 / Math.sqrt(squash);
  const sy = Math.sqrt(squash);

  // Soft organic body: 12-point blob with gentle breathing wobble, flatter pear-shaped bottom.
  const N = 12;
  const pts: [number, number][] = Array.from({ length: N }, (_, i) => {
    const th = (i / N) * Math.PI * 2 - Math.PI / 2;
    const rr = r * (1 + 0.03 * Math.sin(t * 1.6 + i * 2.1 + seed));
    let x = Math.cos(th) * rr * sx;
    let y = Math.sin(th) * rr * sy;
    if (y > 0) {
      y *= 0.9;
      x *= 1.05;
    }
    return [x, y];
  });
  const top = -r * sy;

  // Crest (AGGRESSION): 2..6 rounded spikes, taller with risk, swaying.
  const k = 2 + Math.round(risk * 4);
  const spread = 0.32 + 0.09 * k;
  const crest = Array.from({ length: k }, (_, j) => {
    const a = -Math.PI / 2 + (k === 1 ? 0 : -spread + (2 * spread * j) / (k - 1)) + 0.06 * Math.sin(t * 3 + j + seed);
    const half = (spread / k) * 0.95 + 0.05;
    const base = r * 0.82;
    const tipR = r * (1.08 + 0.16 + risk * 0.5 * (1 - 0.25 * Math.abs(j - (k - 1) / 2) / Math.max(1, k / 2)));
    const bl: [number, number] = [Math.cos(a - half) * base * sx, Math.sin(a - half) * base * sy];
    const br: [number, number] = [Math.cos(a + half) * base * sx, Math.sin(a + half) * base * sy];
    const tip: [number, number] = [Math.cos(a) * tipR * sx, Math.sin(a) * tipR * sy];
    return `M${f(bl[0])},${f(bl[1])}Q${f((bl[0] + tip[0]) / 2 - Math.sin(a) * 2)},${f((bl[1] + tip[1]) / 2)} ${f(tip[0])},${f(tip[1])}Q${f((br[0] + tip[0]) / 2 + Math.sin(a) * 2)},${f((br[1] + tip[1]) / 2)} ${f(br[0])},${f(br[1])}Z`;
  });

  // Face
  const shocked = mood === "shocked";
  const dead = mood === "dead";
  const blink = !dead && ((t + seed * 0.37) % 4.2) < 0.13;
  const ey = -r * 0.14 * sy;
  const erx = r * 0.2 * (shocked ? 1.18 : 1);
  const ery = r * 0.24 * (shocked ? 1.25 : 1) * (blink ? 0.12 : 1);
  const pr = r * (shocked ? 0.065 : 0.105);
  const lx = Math.max(-1, Math.min(1, look[0])) * r * 0.08;
  const ly = Math.max(-1, Math.min(1, look[1])) * r * 0.06;
  const my = r * 0.3 * sy;

  return (
    <g>
      {/* feet */}
      {[-1, 1].map((s) => (
        <ellipse key={s} cx={s * r * 0.32} cy={r * 0.9 * sy} rx={r * 0.18} ry={r * 0.1} fill={col.dark} />
      ))}
      {/* crest */}
      {crest.map((d, j) => (
        <path key={j} d={d} fill={col.crest} stroke={col.crest} strokeWidth={Math.max(1.5, r * 0.06)} strokeLinejoin="round" />
      ))}
      {/* body + belly */}
      <path d={blobPath(pts)} fill={col.body} stroke={col.dark} strokeOpacity={0.35} strokeWidth={Math.max(1, r * 0.03)} />
      <ellipse cx={0} cy={r * 0.38 * sy} rx={r * 0.5 * sx} ry={r * 0.38 * sy} fill={col.belly} opacity={0.55} />
      {/* soft top highlight */}
      <ellipse cx={-r * 0.32} cy={top * 0.62} rx={r * 0.22} ry={r * 0.1} fill="#ffffff" opacity={0.22} transform={`rotate(-25 ${f(-r * 0.32)} ${f(top * 0.62)})`} />

      {/* eyes */}
      {[-1, 1].map((s) => {
        const ex = s * r * 0.33 * sx;
        if (dead) {
          const d = r * 0.11;
          return (
            <path key={s} d={`M${f(ex - d)},${f(ey - d)}L${f(ex + d)},${f(ey + d)}M${f(ex + d)},${f(ey - d)}L${f(ex - d)},${f(ey + d)}`} stroke={col.dark} strokeWidth={Math.max(1.5, r * 0.055)} strokeLinecap="round" />
          );
        }
        return (
          <g key={s}>
            <ellipse cx={ex} cy={ey} rx={erx} ry={ery} fill="#fbfdff" />
            {!blink && (
              <>
                <circle cx={ex + lx} cy={ey + ly + r * 0.02} r={pr} fill="#14161c" />
                <circle cx={ex + lx - pr * 0.35} cy={ey + ly - pr * 0.3} r={Math.max(0.8, pr * 0.35)} fill="#ffffff" />
              </>
            )}
          </g>
        );
      })}

      {/* brows: worried when stressed, raised when shocked */}
      {(mood === "stressed" || shocked) &&
        [-1, 1].map((s) => {
          const outer = s * r * 0.47 * sx;
          const inner = s * r * 0.2 * sx;
          const yo = ey - r * (shocked ? 0.5 : 0.36);
          const yi = ey - r * (shocked ? 0.52 : 0.47);
          return <path key={s} d={`M${f(outer)},${f(yo)}L${f(inner)},${f(yi)}`} stroke={col.dark} strokeWidth={Math.max(1.4, r * 0.045)} strokeLinecap="round" />;
        })}

      {/* cheeks when happy */}
      {mood === "happy" &&
        [-1, 1].map((s) => <ellipse key={s} cx={s * r * 0.5 * sx} cy={ey + r * 0.26} rx={r * 0.11} ry={r * 0.065} fill="#ff7aa2" opacity={0.55} />)}

      {/* mouth */}
      {mood === "happy" && (
        <path d={`M${f(-r * 0.2)},${f(my - r * 0.04)}Q0,${f(my + r * 0.24)} ${f(r * 0.2)},${f(my - r * 0.04)}Q0,${f(my + r * 0.05)} ${f(-r * 0.2)},${f(my - r * 0.04)}Z`} fill={col.dark} />
      )}
      {mood === "neutral" && (
        <path d={`M${f(-r * 0.11)},${f(my)}Q0,${f(my + r * 0.07)} ${f(r * 0.11)},${f(my)}`} fill="none" stroke={col.dark} strokeWidth={Math.max(1.4, r * 0.045)} strokeLinecap="round" />
      )}
      {mood === "stressed" && (
        <path
          d={`M${f(-r * 0.17)},${f(my + r * 0.05)}Q${f(-r * 0.085)},${f(my - r * 0.04)} 0,${f(my + r * 0.03)}Q${f(r * 0.085)},${f(my + r * 0.1)} ${f(r * 0.17)},${f(my)}`}
          fill="none"
          stroke={col.dark}
          strokeWidth={Math.max(1.4, r * 0.045)}
          strokeLinecap="round"
        />
      )}
      {shocked && <ellipse cx={0} cy={my + r * 0.04} rx={r * 0.085} ry={r * 0.12} fill={col.dark} />}
      {dead && (
        <path d={`M${f(-r * 0.15)},${f(my)}l${f(r * 0.075)},${f(-r * 0.05)}l${f(r * 0.075)},${f(r * 0.05)}l${f(r * 0.075)},${f(-r * 0.05)}l${f(r * 0.075)},${f(r * 0.05)}`} fill="none" stroke={col.dark} strokeWidth={Math.max(1.4, r * 0.04)} strokeLinecap="round" />
      )}

      {/* sweat drop on a big loss */}
      {bigLoss && !dead && (
        <path
          d={(() => {
            const x = r * 0.68 * sx;
            const y = -r * 0.3 + ((t * 0.6) % 1) * r * 0.25;
            const s = r * 0.1;
            return `M${f(x)},${f(y - s * 1.6)}Q${f(x + s)},${f(y)} ${f(x)},${f(y + s * 0.6)}Q${f(x - s)},${f(y)} ${f(x)},${f(y - s * 1.6)}Z`;
          })()}
          fill="#7cc8ff"
          opacity={0.9}
        />
      )}

      {/* SHIELD bubble from stop-loss */}
      {shield && !dead && (
        <g>
          <circle cx={0} cy={-r * 0.05} r={r * 1.42} fill={`hsl(${hue} 70% 70%)`} fillOpacity={0.03 + guard * 0.09} stroke="#dfe9ff" strokeOpacity={0.1 + guard * 0.38} strokeWidth={0.8 + guard * 1.6} />
          <path
            d={`M${f(-r * 1.0)},${f(-r * 0.95)}A${f(r * 1.42)},${f(r * 1.42)} 0 0 1 ${f(-r * 0.2)},${f(-r * 1.45)}`}
            fill="none"
            stroke="#ffffff"
            strokeOpacity={0.12 + guard * 0.3}
            strokeWidth={1 + guard * 1.2}
            strokeLinecap="round"
          />
        </g>
      )}

      {/* newborn sparkles */}
      {newborn &&
        [0, 1, 2, 3].map((j) => {
          const a = t * 0.9 + (j * Math.PI) / 2;
          const s = r * 0.13 * (0.55 + 0.45 * Math.sin(t * 5 + j * 1.3));
          return <path key={j} d={star(Math.cos(a) * r * 1.62, -r * 0.1 + Math.sin(a) * r * 1.35, s)} fill="#fff3b0" />;
        })}
    </g>
  );
}

/** Static mini avatar for cards. */
export function CreatureAvatar({ agent, hue, size = 40, newborn }: { agent: AgentView; hue: number; size?: number; newborn?: boolean }) {
  const mood = newborn ? "happy" : moodOf(agent.lastEpochPnlBps);
  return (
    <svg width={size} height={size} viewBox="-60 -66 120 122" aria-hidden className="shrink-0">
      <CreatureBody r={34} hue={hue} dna={agent} mood={mood} seed={agent.id} newborn={newborn} bigLoss={agent.lastEpochPnlBps <= -300} />
    </svg>
  );
}
