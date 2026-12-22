/**
 * Made-up channels for guest mode (/try). These are never stored and never
 * mixed with real members: ids start with "sample-", and guest mode never
 * touches Firestore, the deck store, or the real /api routes.
 */
import { PLUS_SUBSCRIBER_MIN, type Creator } from "@/data/creators";

export const SAMPLE_ID_PREFIX = "sample-";

const thumb = (hue: number, label: string) =>
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9"><rect width="16" height="9" fill="hsl(${hue} 35% 18%)"/><text x="8" y="5.6" font-size="2" text-anchor="middle" fill="#f4ead9" font-family="sans-serif">${label}</text></svg>`,
  );

const base = { fit: 0, rating: 0, county: null, plus: false } as const;

export const SAMPLE_CREATORS: Creator[] = [
  {
    ...base,
    id: "sample-1",
    name: "Pixel Pantry",
    channel: "@pixelpantry",
    subscribers: 1_800,
    avgViews: 950,
    niches: ["Cooking"],
    location: "us",
    state: "Ohio",
    videoTitle: "5-minute dorm meals",
    duration: "6:42",
    thumb: thumb(14, "Cooking"),
    openTo: "recipe swaps and weeknight cooking videos",
  },
  {
    ...base,
    id: "sample-2",
    name: "Trailhead Tess",
    channel: "@trailheadtess",
    subscribers: 3_400,
    avgViews: 2_100,
    niches: ["Travel"],
    location: "uk",
    state: null,
    videoTitle: "Wild camping on a budget",
    duration: "12:08",
    thumb: thumb(120, "Travel"),
    openTo: "joint trail vlogs and budget trip diaries",
  },
  {
    ...base,
    id: "sample-3",
    name: "Speedrun Sam",
    channel: "@speedrunsam",
    subscribers: 820,
    avgViews: 400,
    niches: ["Gaming"],
    location: "remote",
    state: null,
    videoTitle: "Any% attempts after midnight",
    duration: "18:41",
    thumb: thumb(260, "Gaming"),
    openTo: "co-op streams and challenge runs",
  },
  {
    ...base,
    id: "sample-4",
    name: "Studio Lumen",
    channel: "@studiolumen",
    subscribers: 12_500,
    avgViews: 6_000,
    niches: ["Tech"],
    location: "europe",
    state: null,
    videoTitle: "Budget camera tests",
    duration: "9:15",
    thumb: thumb(200, "Tech"),
    openTo: "side-by-side gear comparisons",
  },
];

/** Guest cards use the Free-tier subscriber cap, not the in-app 10K size filter. */
export function guestTierLabel(subscribers: number | null): string {
  const cap = PLUS_SUBSCRIBER_MIN.toLocaleString("en-US");
  if (subscribers != null && subscribers >= PLUS_SUBSCRIBER_MIN) {
    return `${cap}+ Subs`;
  }
  return `Under ${cap} Subs`;
}
