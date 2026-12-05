/**
 * Friendly display nicknames, a pure function of the on-chain agent id (unique per id).
 * The on-chain name (e.g. EVO-G22-55) is always shown alongside for verification.
 */
const NAMES = [
  "Mochi", "Pip", "Bubbles", "Ziggy", "Nugget", "Pebble", "Biscuit", "Waffles", "Sprout",
  "Noodle", "Tofu", "Pickles", "Bean", "Gizmo", "Dumpling", "Peanut", "Muffin", "Kiwi",
  "Bonbon", "Marble", "Pudding", "Fizz", "Coco", "Doodle", "Jelly", "Nacho", "Olive",
  "Pretzel", "Rascal", "Tater", "Yuzu", "Zuzu", "Bramble", "Clover", "Dot", "Ember",
];
const SUFFIX = ["", " II", " III", " IV", " V", " VI", " VII", " VIII", " IX", " X"];

export function nick(id: number): string {
  if (!id) return "—";
  const i = id - 1;
  const gen = Math.floor(i / NAMES.length);
  return NAMES[i % NAMES.length] + (SUFFIX[gen] ?? ` ${gen + 1}`);
}
