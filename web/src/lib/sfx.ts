/**
 * Tiny synthesized sound effects (Web Audio, no audio files). Every sound is scheduled on the
 * AudioContext clock, so a whole round's soundtrack is queued once when the round starts and
 * stays in sync with the animation without per-frame work.
 */

const KEY = "darwinvault.sound.v1";
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = true;

export function soundEnabled(): boolean {
  if (typeof window === "undefined") return false;
  const v = localStorage.getItem(KEY);
  enabled = v === null ? true : v === "1";
  return enabled;
}

export function setSoundEnabled(on: boolean) {
  enabled = on;
  localStorage.setItem(KEY, on ? "1" : "0");
  if (on) unlock();
  if (master && ctx) master.gain.setTargetAtTime(on ? 0.55 : 0, ctx.currentTime, 0.02);
}

/** Browsers only allow audio after a user gesture: call from a click / key handler. */
export function unlock() {
  if (typeof window === "undefined") return;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = enabled ? 0.55 : 0;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
}

const ready = () => (enabled && ctx && master && ctx.state === "running" ? { ac: ctx, out: master } : null);

function tone(at: number, freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; to?: number } = {}) {
  const r = ready();
  if (!r) return;
  const { ac, out } = r;
  const t = ac.currentTime + at;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = opts.type ?? "sine";
  o.frequency.setValueAtTime(freq, t);
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.2, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(
  at: number,
  dur: number,
  opts: {
    gain?: number;
    lowpass?: number;
    highpass?: number;
    attack?: number;
  } = {},
) {
  const r = ready();
  if (!r) return;
  const { ac, out } = r;
  const t = ac.currentTime + at;
  const len = Math.ceil(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = opts.highpass ? "highpass" : "lowpass";
  f.frequency.value = opts.highpass ?? opts.lowpass ?? 800;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.3, t + (opts.attack ?? 0.01));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(out);
  src.start(t);
  src.stop(t + dur + 0.05);
}

export const sfx = {
  thunder: (at: number) => {
    noise(at, 0.12, { gain: 0.35, highpass: 2500 }); // the crack
    noise(at + 0.05, 1.6, { gain: 0.5, lowpass: 180, attack: 0.08 }); // the rumble
  },
  sunshine: (at: number) => [523, 659, 784, 1047].forEach((f, i) => tone(at + i * 0.09, f, 0.5, { type: "triangle", gain: 0.09 })),
  breeze: (at: number) => noise(at, 1.1, { gain: 0.07, lowpass: 600, attack: 0.4 }),
  munch: (at: number) => {
    tone(at, 420 + Math.random() * 160, 0.07, {
      type: "square",
      gain: 0.05,
      to: 220,
    });
    tone(at + 0.08, 380 + Math.random() * 120, 0.06, {
      type: "square",
      gain: 0.04,
      to: 200,
    });
  },
  drop: (at: number) => tone(at, 300, 0.18, { type: "triangle", gain: 0.06, to: 140 }),
  out: (at: number) =>
    [392, 330, 262].forEach((f, i) =>
      tone(at + i * 0.2, f, 0.32, {
        type: "triangle",
        gain: 0.12,
        to: f * 0.94,
      }),
    ),
  hearts: (at: number) => [880, 1109, 1319].forEach((f, i) => tone(at + i * 0.11, f, 0.35, { gain: 0.08 })),
  hatch: (at: number) => {
    noise(at, 0.06, { gain: 0.25, highpass: 1800 });
    tone(at + 0.05, 600, 0.22, { type: "sine", gain: 0.16, to: 1400 });
  },
  balloon: (at: number) => {
    noise(at, 1.2, { gain: 0.08, lowpass: 900, attack: 0.5 });
    tone(at + 0.3, 700, 0.5, { type: "sine", gain: 0.05, to: 1100 });
  },
  land: (at: number) => tone(at, 220, 0.15, { type: "sine", gain: 0.15, to: 110 }),
};
