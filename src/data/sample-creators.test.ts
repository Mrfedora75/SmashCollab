import { describe, expect, it } from "vitest";
import { PLUS_SUBSCRIBER_MIN } from "@/data/creators";
import { SAMPLE_CREATORS, guestTierLabel } from "@/data/sample-creators";
import { openToLine } from "@/lib/format";

describe("guest sample cards", () => {
  it("uses natural creator bios instead of stacked sample labels", () => {
    for (const creator of SAMPLE_CREATORS) {
      expect(creator.openTo.toLowerCase()).not.toContain("sample");
      expect(creator.videoTitle.toLowerCase()).not.toContain("sample");
      expect(creator.name.toLowerCase()).not.toContain("sample");
      expect(creator.duration.toLowerCase()).not.toBe("sample");
      expect(openToLine(creator.openTo)).not.toMatch(/sample channel/i);
    }
    expect(openToLine(SAMPLE_CREATORS[0].openTo)).toBe("Open to recipe swaps and weeknight cooking videos.");
  });

  it("labels guest cards with the Free-tier 5,000 subscriber cap", () => {
    expect(guestTierLabel(1_800)).toBe("Under 5,000 Subs");
    expect(guestTierLabel(PLUS_SUBSCRIBER_MIN - 1)).toBe("Under 5,000 Subs");
    expect(guestTierLabel(PLUS_SUBSCRIBER_MIN)).toBe("5,000+ Subs");
    expect(guestTierLabel(12_500)).toBe("5,000+ Subs");
    expect(guestTierLabel(1_800)).not.toMatch(/10K/i);
  });
});
