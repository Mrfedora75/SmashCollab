/**
 * Pure helpers for reconciling a creator profile held in this browser with the
 * copy saved in Firestore (`users/{uid}`). No Firebase imports, so it is unit-testable.
 */
import { PROFILE_COUNTRIES, US_STATES, type ProfileCountry, type UsState } from "@/data/creators";
import type { DeskProfile } from "@/components/matchcut/onboarding-storage";
import { isUploadedAvatar } from "@/lib/avatar";
import { createdAtMs } from "@/lib/founding-creator";

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isCountry(value: unknown): value is ProfileCountry {
  return typeof value === "string" && PROFILE_COUNTRIES.some((item) => item.id === value);
}

function isUsState(value: unknown): value is UsState {
  return typeof value === "string" && (US_STATES as readonly string[]).includes(value);
}

/** A DeskProfile from a Firestore `users/{uid}` document, or null if it is not a finished profile. */
export function profileFromDoc(data: Record<string, unknown> | null | undefined): DeskProfile | null {
  if (!data) return null;
  const niches = Array.isArray(data.niches) ? data.niches.filter((n): n is string => typeof n === "string" && n.trim().length > 0) : [];
  if (typeof data.channel !== "string" || !data.channel || niches.length === 0) return null;
  const country = isCountry(data.country) ? data.country : "";
  return {
    displayName: str(data.displayName) || data.channel,
    channel: data.channel,
    channelId: str(data.channelId) || undefined,
    subscribers:
      typeof data.subscriberCount === "number"
        ? data.subscriberCount
        : data.subscriberCount === null
          ? 0
          : typeof data.subscribers === "number"
            ? data.subscribers
            : 0,
    subscribersKnown: data.subscriberCount === null ? false : undefined,
    subscribersHidden: data.subscriberCount === null ? true : undefined,
    avgViews: typeof data.avgViews === "number" && Number.isFinite(data.avgViews) ? data.avgViews : 0,
    avgViewsKnown: typeof data.avgViews === "number" && Number.isFinite(data.avgViews),
    niches,
    bio: str(data.bio).slice(0, 150),
    avatar: str(data.avatar) || null,
    country,
    state: country === "us" && isUsState(data.state) ? data.state : null,
    county: str(data.county).slice(0, 40),
    ageConfirmed: data.ageConfirmed === true,
    paused: data.paused === true,
    // Older profiles have no saved choice: leave it unset so this device's choice is used.
    ...(typeof data.notificationsEnabled === "boolean" ? { notificationsEnabled: data.notificationsEnabled } : {}),
    createdAt: "createdAt" in data ? createdAtMs(data.createdAt) : null,
  };
}

/**
 * Onboarding / re-verify saves: anything the creator has not filled in on this
 * device is taken from the saved Firestore profile, so a fresh device (or a
 * cleared browser) never writes an empty bio, country, state, county, niches,
 * display name, or photo over what is already saved. Deliberate edits go
 * through the profile dashboard, which saves exactly what was typed.
 */
export function fillFromSaved(local: DeskProfile, saved: Record<string, unknown> | null | undefined): DeskProfile {
  if (!saved) return local;
  const next: DeskProfile = { ...local };
  if (saved.ageConfirmed === true) next.ageConfirmed = true;
  if (next.paused === undefined && typeof saved.paused === "boolean") next.paused = saved.paused;
  if (next.notificationsEnabled === undefined && typeof saved.notificationsEnabled === "boolean") {
    next.notificationsEnabled = saved.notificationsEnabled;
  }
  if (next.createdAt === undefined && "createdAt" in saved) next.createdAt = createdAtMs(saved.createdAt);
  else if (next.createdAt === undefined && saved) next.createdAt = null;
  if (!next.bio?.trim() && str(saved.bio).trim()) next.bio = str(saved.bio).slice(0, 150);
  if (!next.displayName?.trim() && str(saved.displayName).trim()) next.displayName = str(saved.displayName);
  if (!next.avatar && str(saved.avatar)) next.avatar = str(saved.avatar);
  if (next.niches.length === 0 && Array.isArray(saved.niches)) {
    next.niches = saved.niches.filter((n): n is string => typeof n === "string" && n.trim().length > 0);
  }
  if (!next.country && isCountry(saved.country)) {
    next.country = saved.country;
    next.state = saved.country === "us" && isUsState(saved.state) ? saved.state : null;
    next.county = str(saved.county).slice(0, 40);
  } else if (next.country && next.country === saved.country) {
    if (!next.state && next.country === "us" && isUsState(saved.state)) next.state = saved.state;
    if (!next.county?.trim() && str(saved.county).trim()) next.county = str(saved.county).slice(0, 40);
  }
  return next;
}

/**
 * Display name to keep after a YouTube re-verify. The name is owner-editable
 * (profile dashboard), so a saved name for the same channel wins over the
 * Google account name / channel title that verification reports. The verified
 * name is only used when nothing is saved or the profile belongs to another channel.
 */
export function reverifiedDisplayName(
  existing: Pick<DeskProfile, "displayName" | "channelId">,
  verified: { displayName: string; channelId: string },
): string {
  const sameChannel = !existing.channelId || existing.channelId === verified.channelId;
  const saved = existing.displayName?.trim() ?? "";
  if (sameChannel && saved) return saved;
  return verified.displayName || saved;
}

/**
 * Photo to keep after a YouTube re-verify: a photo the creator uploaded for the
 * same channel wins over the channel thumbnail that verification reports.
 */
export function reverifiedAvatar(
  existing: Pick<DeskProfile, "avatar" | "channelId">,
  verified: { avatar: string | null; channelId: string },
): string | null {
  const sameChannel = !existing.channelId || existing.channelId === verified.channelId;
  if (sameChannel && isUploadedAvatar(existing.avatar)) return existing.avatar;
  return verified.avatar ?? (sameChannel ? existing.avatar : null);
}

/**
 * Average views are unknown only when YouTube did not return statistics. That case arrives
 * as 0 views plus an unknown, non-hidden subscriber count. A hidden count can still have a
 * real average, including a true 0.
 */
export function avgViewsWereMeasured(input: {
  subscribersKnown?: boolean;
  subscribersHidden?: boolean;
  avgViews: number;
}): boolean {
  return !(input.subscribersKnown === false && input.subscribersHidden !== true && input.avgViews === 0);
}

/**
 * Profile rebuilt after a YouTube re-verify: channel stats come from verification, everything
 * the creator set (niches, bio, location, photo, name, age confirmation) is kept.
 */
export function reverifiedProfile(
  existing: DeskProfile,
  verified: {
    displayName: string;
    channel: string;
    channelId: string;
    subscribers: number;
    subscribersKnown?: boolean;
    subscribersHidden?: boolean;
    avgViews: number;
    avatar: string | null;
  },
): DeskProfile {
  // Statistics were missing entirely: keep the counts we already had.
  const statsMissing = verified.subscribersKnown === false && verified.subscribersHidden !== true;
  return {
    displayName: reverifiedDisplayName(existing, verified),
    channel: verified.channel,
    channelId: verified.channelId,
    subscribers: statsMissing ? existing.subscribers : verified.subscribers,
    subscribersKnown: statsMissing ? existing.subscribersKnown : verified.subscribersKnown,
    subscribersHidden: verified.subscribersHidden === true ? true : statsMissing ? existing.subscribersHidden : false,
    avgViews: statsMissing && verified.avgViews === 0 ? existing.avgViews : verified.avgViews,
    avgViewsKnown:
      statsMissing && verified.avgViews === 0 ? existing.avgViewsKnown : avgViewsWereMeasured(verified),
    niches: existing.niches,
    bio: existing.bio,
    avatar: reverifiedAvatar(existing, verified),
    country: existing.country,
    state: existing.state,
    county: existing.county,
    // Re-verifying never un-confirms the 18+ checkbox (and never confirms it either).
    ageConfirmed: existing.ageConfirmed === true,
    paused: existing.paused === true,
    ...(typeof existing.notificationsEnabled === "boolean" ? { notificationsEnabled: existing.notificationsEnabled } : {}),
    ...(existing.createdAt !== undefined ? { createdAt: existing.createdAt } : {}),
  };
}
