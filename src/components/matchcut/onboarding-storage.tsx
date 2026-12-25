import { PROFILE_COUNTRIES, US_STATES, normalizeFilterNiche, type ProfileCountry, type UsState } from "@/data/creators";

const TERMS_KEY = "matchcut-terms";
const PROFILE_KEY = "matchcut-profile";
export const SESSION_KEY = "matchcut-signed-in";

export type DeskProfile = {
  displayName: string;
  channel: string;
  channelId?: string;
  subscribers: number;
  /** False when YouTube did not return a usable subscriber count. */
  subscribersKnown?: boolean;
  /** True when the channel hides its subscriber count. */
  subscribersHidden?: boolean;
  avgViews: number;
  /** False when average views were never returned. Absent on older saved profiles. */
  avgViewsKnown?: boolean;
  niches: string[];
  bio: string;
  avatar: string | null;
  country?: ProfileCountry | "";
  state?: UsState | null;
  county?: string;
  /** Ticked "I am 18 or older" (required before the profile is saved; see profile-policy.ts). */
  ageConfirmed?: boolean;
  /** "Pause collabs": hidden from other creators' decks and search. Missing = not paused. */
  paused?: boolean;
  /** Settings > "Enable Push Notifications", saved on the account. Missing = not chosen yet (use this device's choice). */
  notificationsEnabled?: boolean;
  /**
   * Profile first-saved time in milliseconds. `null` means the saved document has
   * no timestamp (legacy founding profile). Missing means not loaded yet.
   */
  createdAt?: number | null;
};

export type VerifiedChannel = {
  displayName: string;
  channel: string;
  channelId: string;
  subscribers: number;
  subscribersKnown?: boolean;
  subscribersHidden?: boolean;
  avgViews: number;
  avatar: string | null;
  premium?: boolean;
  premiumUntil?: number | null;
};

function isCountry(value: unknown): value is ProfileCountry {
  return typeof value === "string" && PROFILE_COUNTRIES.some((item) => item.id === value);
}

function isUsState(value: unknown): value is UsState {
  return typeof value === "string" && (US_STATES as readonly string[]).includes(value);
}

function isAvatarUrl(value: string): boolean {
  return (
    value.startsWith("data:image/") ||
    value.startsWith("https://") ||
    value.startsWith("http://")
  );
}

export function loadTerms(): boolean {
  return localStorage.getItem(TERMS_KEY) === "accepted";
}

export function saveProfile(profile: DeskProfile) {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  localStorage.setItem(SESSION_KEY, "1");
}

export function loadProfile(): DeskProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DeskProfile>;
    const niches = Array.isArray(parsed.niches)
      ? parsed.niches.flatMap((item) => {
          const next = typeof item === "string" ? normalizeFilterNiche(item) : null;
          return next ? [next] : [];
        }).filter((item, index, all) => all.findIndex((other) => other.toLowerCase() === item.toLowerCase()) === index)
      : [];
    if (typeof parsed.channel !== "string" || typeof parsed.subscribers !== "number" || niches.length === 0) {
      return null;
    }
    const avatar =
      typeof parsed.avatar === "string" && isAvatarUrl(parsed.avatar) ? parsed.avatar : null;
    const country = isCountry(parsed.country) ? parsed.country : "";
    const state = country === "us" && isUsState(parsed.state) ? parsed.state : null;
    const county = typeof parsed.county === "string" ? parsed.county.trim().slice(0, 40) : "";
    return {
      displayName:
        typeof parsed.displayName === "string" && parsed.displayName.trim()
          ? parsed.displayName
          : parsed.channel,
      channel: parsed.channel,
      channelId: typeof parsed.channelId === "string" ? parsed.channelId : undefined,
      subscribers: parsed.subscribers,
      subscribersKnown: parsed.subscribersKnown === false ? false : undefined,
      subscribersHidden: parsed.subscribersHidden === true ? true : undefined,
      avgViews: typeof parsed.avgViews === "number" ? parsed.avgViews : 0,
      ...(parsed.avgViewsKnown === false ? { avgViewsKnown: false as const } : parsed.avgViewsKnown === true ? { avgViewsKnown: true as const } : {}),
      niches,
      bio: typeof parsed.bio === "string" ? parsed.bio.slice(0, 150) : "",
      avatar,
      country,
      state,
      county,
      ageConfirmed: parsed.ageConfirmed === true,
      ...(typeof parsed.paused === "boolean" ? { paused: parsed.paused } : {}),
      ...(typeof parsed.notificationsEnabled === "boolean" ? { notificationsEnabled: parsed.notificationsEnabled } : {}),
      ...(parsed.createdAt === null
        ? { createdAt: null }
        : typeof parsed.createdAt === "number" && Number.isFinite(parsed.createdAt)
          ? { createdAt: parsed.createdAt }
          : {}),
    };
  } catch {
    return null;
  }
}

export { TERMS_KEY };
