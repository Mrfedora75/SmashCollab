export const NICHES = [
  "Paranormal",
  "Music",
  "80s/90s Nostalgia",
  "True Crime",
  "Tech",
  "Fitness",
  "Cooking",
  "Home",
  "Travel",
  "DIY",
  "Beauty",
  "Finance",
  "Education",
  "Gaming",
] as const;

export type Niche = (typeof NICHES)[number];

export function normalizeFilterNiche(value: string): string | null {
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed || trimmed.length > 40) return null;
  const preset = NICHES.find((item) => item.toLowerCase() === trimmed.toLowerCase());
  return preset ?? trimmed;
}

export const LOCATIONS = [
  { id: "global", label: "Global / Remote Collabs" },
  { id: "us", label: "United States" },
  { id: "us-state", label: "United States (Specific State)" },
  { id: "uk", label: "United Kingdom" },
  { id: "europe", label: "Europe" },
  { id: "latam", label: "Latin America" },
] as const;

export type LocationId = (typeof LOCATIONS)[number]["id"];
export type Region = "us" | "uk" | "europe" | "latam";

export const PROFILE_COUNTRIES = [
  { id: "us", label: "United States" },
  { id: "uk", label: "United Kingdom" },
  { id: "europe", label: "Europe" },
  { id: "latam", label: "Latin America" },
  { id: "other", label: "Other" },
] as const;

export type ProfileCountry = (typeof PROFILE_COUNTRIES)[number]["id"];

export const US_STATES = [
  "Alabama",
  "Alaska",
  "Arizona",
  "Arkansas",
  "California",
  "Colorado",
  "Connecticut",
  "Delaware",
  "Florida",
  "Georgia",
  "Hawaii",
  "Idaho",
  "Illinois",
  "Indiana",
  "Iowa",
  "Kansas",
  "Kentucky",
  "Louisiana",
  "Maine",
  "Maryland",
  "Massachusetts",
  "Michigan",
  "Minnesota",
  "Mississippi",
  "Missouri",
  "Montana",
  "Nebraska",
  "Nevada",
  "New Hampshire",
  "New Jersey",
  "New Mexico",
  "New York",
  "North Carolina",
  "North Dakota",
  "Ohio",
  "Oklahoma",
  "Oregon",
  "Pennsylvania",
  "Rhode Island",
  "South Carolina",
  "South Dakota",
  "Tennessee",
  "Texas",
  "Utah",
  "Vermont",
  "Virginia",
  "Washington",
  "West Virginia",
  "Wisconsin",
  "Wyoming",
] as const;

export type UsState = (typeof US_STATES)[number];

export type Creator = {
  id: string;
  name: string;
  channel: string;
  /** YouTube channel id (usually UC…). Absent on sample cards and any profile without a verified id. */
  channelId?: string;
  /**
   * Public subscriber count, including a real 0. Null when the count is hidden
   * or YouTube never returned statistics (see subscribersKnown / subscribersHidden).
   */
  subscribers: number | null;
  /** False when the count is hidden or was never fetched. Absent means "subscribers is a real number". */
  subscribersKnown?: boolean;
  /** True when the channel hides its subscriber count. */
  subscribersHidden?: boolean;
  /** Typical views. Null when YouTube never returned statistics — not the same as a real 0. */
  avgViews: number | null;
  niches: string[];
  location: Region | "remote";
  state: UsState | null;
  county?: string | null;
  videoTitle: string;
  duration: string;
  thumb: string;
  openTo: string;
  fit: number;
  rating: number;
  /** Smash Collab Plus member (from the server-written profile field). */
  plus?: boolean;
  /** Early-adopter Founding Creator (from profile createdAt; see founding-creator.ts). */
  foundingCreator?: boolean;
};

export const BRACKETS = [
  { id: "micro", label: "Under 10K Subs", range: "Under 10K", min: 0, max: 10_000 },
  { id: "rising", label: "10K – 100K Subs", range: "10K–100K", min: 10_000, max: 100_000 },
  { id: "flagship", label: "100K+ Subs", range: "100K+", min: 100_000, max: Number.POSITIVE_INFINITY },
] as const;

export const FREE_DAILY = 4;
export const PLUS_SUBSCRIBER_MIN = 5_000;
export const FLAGSHIP_INDEX = BRACKETS.length - 1;

/** Unknown counts sit in the lowest bracket so a filter never throws and they only match "Under 10K". */
export function bracketIndex(subscribers: number | null): number {
  if (subscribers == null || !Number.isFinite(subscribers)) return 0;
  const index = BRACKETS.findIndex((bracket) => subscribers >= bracket.min && subscribers < bracket.max);
  return index === -1 ? FLAGSHIP_INDEX : index;
}

export function isPlusChannel(subscribers: number | null): boolean {
  return subscribers != null && subscribers >= PLUS_SUBSCRIBER_MIN;
}

export function bracketOf(subscribers: number | null) {
  return BRACKETS[bracketIndex(subscribers)];
}
