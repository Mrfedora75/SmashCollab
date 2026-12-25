import { describe, expect, it } from "vitest";
import {
  SHARE_SITE_URL,
  nicheLine,
  shareAudienceFigures,
  shareAudienceLine,
  shareCardFilename,
  shareOnFacebookUrl,
  shareOnXUrl,
  sharePostText,
  wrapCanvasText,
} from "@/lib/share-cards";

describe("share card copy", () => {
  it("never turns a hidden or unavailable count into 0", () => {
    expect(
      shareAudienceFigures({
        subscribers: 0,
        subscribersKnown: false,
        subscribersHidden: true,
        avgViews: 80,
      }),
    ).toEqual({ subscribers: "Hidden", avgViews: "80" });
    expect(
      shareAudienceLine({
        subscribers: 0,
        subscribersKnown: false,
        subscribersHidden: false,
        avgViews: 0,
        avgViewsKnown: false,
      }),
    ).toBe("Subscriber count unavailable · Average views unavailable");
    expect(shareAudienceFigures({ subscribers: 0, avgViews: 0 })).toEqual({ subscribers: "0", avgViews: "0" });
  });

  it("builds post text that always links back to smashcollab.com", () => {
    const open = sharePostText({
      kind: "open",
      channel: "@wasp",
      niches: ["Paranormal", "History"],
      audience: { subscribers: 1200, avgViews: 90 },
    });
    expect(open).toContain("@wasp is open for collabs");
    expect(open).toContain(SHARE_SITE_URL);
    expect(sharePostText({ kind: "founding", channel: "@wasp", niches: [] })).toContain("Founding Creator");
    expect(
      sharePostText({ kind: "locked", creatorA: "@wasp", creatorB: "@nightwatch" }),
    ).toBe(`@wasp × @nightwatch — Collab Locked In! Coming soon. Matched on Smash Collab — ${SHARE_SITE_URL}`);
  });

  it("points X and Facebook shares at the live site", () => {
    expect(shareOnXUrl("Hello smashcollab.com")).toContain("twitter.com/intent/tweet");
    expect(shareOnFacebookUrl()).toContain(encodeURIComponent(SHARE_SITE_URL));
    expect(shareCardFilename({ kind: "open", channel: "@a", niches: [], audience: { subscribers: 1, avgViews: 1 } })).toMatch(
      /\.png$/,
    );
  });

  it("joins niches and wraps long canvas lines", () => {
    expect(nicheLine(["Paranormal", "History", "Travel", "Music"])).toBe("Paranormal · History · Travel");
    const lines = wrapCanvasText((text) => text.length * 10, "one two three four five", 80, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1]?.endsWith("…")).toBe(true);
  });
});
