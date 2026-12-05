import type { AgentView } from "./types";

/**
 * Friendly display nicknames, derived from on-chain data only. The 4 founders keep the same
 * name in every season (they are "the originals coming back"); everyone else is named by agent
 * id, which is unique. The on-chain name (e.g. EVO-G22-55) is always shown alongside.
 */
const FOUNDERS: Record<string, string> = { "APEX-TREND": "Mochi", "IRON-SHIELD": "Pip", "HYPER-LEVER": "Bubbles", "CONTRA-PULSE": "Ziggy" };
const NAMES = [
  "Nugget", "Pebble", "Biscuit", "Waffles", "Sprout", "Noodle", "Tofu", "Pickles", "Bean",
  "Gizmo", "Dumpling", "Peanut", "Muffin", "Kiwi", "Bonbon", "Marble", "Pudding", "Fizz",
  "Coco", "Doodle", "Jelly", "Nacho", "Olive", "Pretzel", "Rascal", "Tater", "Yuzu", "Zuzu",
  "Bramble", "Clover", "Dot", "Ember",
];
const SUFFIX = ["", " II", " III", " IV", " V", " VI", " VII", " VIII", " IX", " X"];

export function nickOf(a: Pick<AgentView, "id" | "name" | "origin">): string {
  if (a.origin === 0 && FOUNDERS[a.name]) return FOUNDERS[a.name];
  const i = a.id - 1;
  const gen = Math.floor(i / NAMES.length);
  return NAMES[i % NAMES.length] + (SUFFIX[gen] ?? ` ${gen + 1}`);
}

export function nick(id: number, byId: Map<number, AgentView>): string {
  if (!id) return "—";
  const a = byId.get(id);
  return a ? nickOf(a) : `#${id}`;
}
