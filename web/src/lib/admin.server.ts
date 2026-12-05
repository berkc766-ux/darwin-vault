import "server-only";
import { createHash, timingSafeEqual } from "crypto";
import { ROUND_COOLDOWN_S } from "./config";
import { readState } from "./state.server";

/**
 * Who may spend the operator wallet's gas, and how fast.
 * - Admin (request carries the ADMIN_SECRET in `x-admin-key`): unlimited rounds, new seasons.
 * - Everyone else: one round per ROUND_COOLDOWN_S seconds, measured from the last round's
 *   on-chain block timestamp, so every server instance agrees on the clock.
 */

const digest = (s: string) => createHash("sha256").update(s).digest();

export function isAdmin(req: Request): boolean {
  const secret = process.env.ADMIN_SECRET;
  const given = req.headers.get("x-admin-key");
  if (!secret || !given) return false;
  return timingSafeEqual(digest(secret), digest(given)); // equal-length digests: no length leak
}

export const adminConfigured = () => !!process.env.ADMIN_SECRET;

// Per-instance guard: two visitors clicking in the same instant can't both slip past the check.
let lastAcceptedAt = 0;

/** Seconds a visitor still has to wait before the next round (0 = go). */
export async function cooldownLeft(): Promise<number> {
  const state = await readState();
  const last = state.epochs.at(-1)?.timestamp ?? 0;
  const lastMs = Math.max(last * 1000, lastAcceptedAt);
  return Math.max(0, Math.ceil((lastMs + ROUND_COOLDOWN_S * 1000 - Date.now()) / 1000));
}

export function markAccepted() {
  lastAcceptedAt = Date.now();
}
