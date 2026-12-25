/**
 * Founding Creator: early-adopter badge for Smash Collab's launch year.
 *
 * Rule (deterministic, no extra Firestore field, no rules change):
 *   A creator is a Founding Creator when their profile `createdAt` is missing
 *   (legacy profiles saved before the timestamp existed) OR when `createdAt`
 *   is strictly before 1 January 2027 00:00:00.000 UTC.
 *
 * Smash Collab's public repo started on 23 September 2026, so everyone who
 * joined during 2026 is in the founding window. Join time is already stored
 * as `createdAt` on `users/{uid}` when the profile is first saved.
 */

/** Exclusive cutoff: 1 January 2027 00:00:00.000 UTC. */
export const FOUNDING_CREATOR_CUTOFF_MS = Date.UTC(2027, 0, 1);

export const FOUNDING_CREATOR_LABEL = "Founding Creator";

/** Milliseconds since epoch from a Firestore Timestamp, a number, or a Date. */
export function createdAtMs(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  if (value && typeof value === "object") {
    const stamp = value as { toMillis?: unknown; seconds?: unknown; _seconds?: unknown };
    if (typeof stamp.toMillis === "function") {
      try {
        const ms = (stamp.toMillis as () => unknown)();
        if (typeof ms === "number" && Number.isFinite(ms) && ms > 0) return ms;
      } catch {
        // Fall through to seconds.
      }
    }
    const seconds = typeof stamp.seconds === "number" ? stamp.seconds : typeof stamp._seconds === "number" ? stamp._seconds : null;
    if (seconds != null && Number.isFinite(seconds) && seconds > 0) return Math.floor(seconds * 1000);
  }
  return null;
}

/**
 * True when this profile belongs to the founding window.
 * `createdAt` undefined means "not loaded yet" and is treated as not founding
 * so a 2027 joiner never flashes the badge. Pass `null` when the saved
 * document has no timestamp (legacy founding profile).
 */
export function isFoundingCreator(createdAt: number | null | undefined): boolean {
  if (createdAt === undefined) return false;
  if (createdAt === null) return true;
  return createdAt < FOUNDING_CREATOR_CUTOFF_MS;
}

/** Server / members payload: missing createdAt is a legacy founding profile. */
export function foundingCreatorFromCreatedAt(value: unknown): boolean {
  if (value == null) return true;
  const ms = createdAtMs(value);
  if (ms == null) return true;
  return ms < FOUNDING_CREATOR_CUTOFF_MS;
}
