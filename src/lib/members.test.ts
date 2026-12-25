import { describe, expect, it } from "vitest";
import { creatorSubscriberFigure, creatorSubscriberSearch, avgViewsFigure } from "@/lib/format";
import { creatorFromMember, memberAudience } from "@/lib/members";

describe("memberAudience", () => {
  it("keeps a real 0, and does not turn a missing or hidden count into 0", () => {
    expect(memberAudience({ subscriberCount: 0, subscribersKnown: true, subscribersHidden: false, avgViews: 0 })).toEqual({
      subscribers: 0,
      subscribersKnown: true,
      subscribersHidden: false,
      avgViews: 0,
    });
    expect(
      memberAudience({ subscriberCount: null, subscribersKnown: false, subscribersHidden: true, avgViews: 80 }),
    ).toMatchObject({ subscribers: null, subscribersKnown: false, subscribersHidden: true, avgViews: 80 });
    expect(
      memberAudience({ subscriberCount: null, subscribersKnown: false, subscribersHidden: false, avgViews: null }),
    ).toMatchObject({ subscribers: null, subscribersKnown: false, subscribersHidden: false, avgViews: null });
    // Legacy payload: explicit null, no flags, is the stored hidden count.
    expect(memberAudience({ subscriberCount: null, avgViews: 12 })).toMatchObject({
      subscribers: null,
      subscribersKnown: false,
      subscribersHidden: true,
      avgViews: 12,
    });
    // Omitted fields used to become 0 on the card.
    expect(memberAudience({})).toEqual({
      subscribers: null,
      subscribersKnown: false,
      subscribersHidden: false,
      avgViews: null,
    });
  });
});

describe("creator cards from members", () => {
  it("shows Hidden, Unavailable, or a real 0 instead of a fake 0", () => {
    const zero = creatorFromMember("z", {
      channel: "@zero",
      subscriberCount: 0,
      subscribersKnown: true,
      subscribersHidden: false,
      avgViews: 0,
    });
    const hidden = creatorFromMember("h", {
      channel: "@hidden",
      subscriberCount: null,
      subscribersKnown: false,
      subscribersHidden: true,
      avgViews: 80,
    });
    const missing = creatorFromMember("m", {
      channel: "@missing",
      subscriberCount: null,
      subscribersKnown: false,
      subscribersHidden: false,
      avgViews: null,
    });
    expect(zero && creatorSubscriberFigure(zero)).toBe("0");
    expect(zero && avgViewsFigure({ avgViews: zero.avgViews })).toBe("0");
    expect(hidden && creatorSubscriberFigure(hidden)).toBe("Hidden");
    expect(hidden && creatorSubscriberSearch(hidden)).toBe("Hidden");
    expect(hidden && avgViewsFigure({ avgViews: hidden.avgViews })).toBe("80");
    expect(missing && creatorSubscriberFigure(missing)).toBe("Unavailable");
    expect(missing && creatorSubscriberSearch(missing)).toBe("Unavailable");
    expect(missing && avgViewsFigure({ avgViews: missing.avgViews })).toBe("Unavailable");
  });

  it("shows the Founding Creator flag from the members payload", () => {
    const founding = creatorFromMember("f", { channel: "@founding", foundingCreator: true });
    const later = creatorFromMember("l", { channel: "@later", foundingCreator: false });
    expect(founding?.foundingCreator).toBe(true);
    expect(later?.foundingCreator).toBe(false);
  });
});
