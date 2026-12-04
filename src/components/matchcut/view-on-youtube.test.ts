import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CardFace } from "@/components/matchcut/card-face";
import { Inbox } from "@/components/matchcut/inbox";
import { ViewOnYouTubeLink, viewOnYouTubeLabel, youtubeChannelHref } from "@/components/matchcut/view-on-youtube";
import type { Creator } from "@/data/creators";
import { creatorFromMember } from "@/lib/members";

const CHANNEL_ID = "UC+pixel/pantry";
const HREF = `https://www.youtube.com/channel/${encodeURIComponent(CHANNEL_ID)}`;

function creator(channelId?: string): Creator {
  return {
    id: "creator-1",
    name: "Pixel Pantry",
    channel: "@pixelpantry",
    ...(channelId === undefined ? {} : { channelId }),
    subscribers: 1_800,
    avgViews: 950,
    niches: ["Cooking"],
    location: "us",
    state: "Ohio",
    county: null,
    videoTitle: "Dorm meals",
    duration: "4:00",
    thumb: "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
    openTo: "recipe swaps",
    fit: 0,
    rating: 4,
  };
}

function youtubeAnchors(html: string): string[] {
  return (html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? []).filter((anchor) => anchor.includes("youtube.com/channel"));
}

function expectViewLink(html: string, channelName = "@pixelpantry") {
  const anchors = youtubeAnchors(html);
  expect(anchors).toHaveLength(1);
  const anchor = anchors[0];
  expect(anchor).toContain(`href="${HREF}"`);
  expect(anchor).toContain('target="_blank"');
  expect(anchor).toContain('rel="noopener noreferrer"');
  expect(anchor).toContain(`aria-label="${viewOnYouTubeLabel(channelName)}"`);
  expect(anchor).toContain("View on YouTube");
  expect(anchor).not.toContain("<svg");
  expect(anchor).not.toContain("?");
  const href = anchor.match(/href="([^"]+)"/)?.[1];
  expect(href).toBe(HREF);
  const url = new URL(href ?? "");
  expect(url.search).toBe("");
  expect(url.hash).toBe("");
  expect(`${url.origin}${url.pathname}`).toBe(HREF);
}

describe("youtube channel link", () => {
  it("builds the public channel URL and encodes the id", () => {
    expect(youtubeChannelHref(CHANNEL_ID)).toBe(HREF);
    expect(HREF).toBe("https://www.youtube.com/channel/UC%2Bpixel%2Fpantry");
    expect(youtubeChannelHref("  UCabc  ")).toBe("https://www.youtube.com/channel/UCabc");
    expect(youtubeChannelHref(undefined)).toBeNull();
    expect(youtubeChannelHref(null)).toBeNull();
    expect(youtubeChannelHref("")).toBeNull();
    expect(youtubeChannelHref("   ")).toBeNull();
  });

  it("renders a new-tab link when there is a channel id", () => {
    const html = renderToStaticMarkup(
      createElement(ViewOnYouTubeLink, { channelId: CHANNEL_ID, channelName: '@sam "the" host' }),
    );
    const anchors = youtubeAnchors(html);
    expect(anchors).toHaveLength(1);
    expect(anchors[0]).toContain(`href="${HREF}"`);
    expect(anchors[0]).toContain('target="_blank"');
    expect(anchors[0]).toContain('rel="noopener noreferrer"');
    expect(anchors[0]).toContain(`aria-label="${viewOnYouTubeLabel('@sam "the" host').replaceAll('"', "&quot;")}"`);
    expect(anchors[0]).not.toContain("<svg");
  });

  it("renders nothing when the channel id is missing or blank", () => {
    for (const channelId of [undefined, null, "", "  "]) {
      const html = renderToStaticMarkup(createElement(ViewOnYouTubeLink, { channelId, channelName: "@pixelpantry" }));
      expect(html).toBe("");
      expect(youtubeAnchors(html)).toHaveLength(0);
    }
  });

  it("puts the link on a channel card only when that card has an id", () => {
    expectViewLink(renderToStaticMarkup(createElement(CardFace, { creator: creator(CHANNEL_ID), locked: false })));
    const without = renderToStaticMarkup(createElement(CardFace, { creator: creator(), locked: false }));
    expect(without).not.toContain("View on YouTube");
    expect(youtubeAnchors(without)).toHaveLength(0);
    const blank = renderToStaticMarkup(createElement(CardFace, { creator: creator("  "), locked: false }));
    expect(blank).not.toContain("View on YouTube");
    expect(youtubeAnchors(blank)).toHaveLength(0);
  });

  it("puts the same link on an inbox channel card, and leaves it off when there is no id", () => {
    const withId = creator(CHANNEL_ID);
    const html = renderToStaticMarkup(
      createElement(Inbox, {
        lookup: (id: string) => (id === withId.id ? withId : undefined),
        pending: [{ creatorId: withId.id, ago: "1h", message: "Want to collab?", title: "Cook together" }],
        accepted: [],
        outbound: [],
        revealInbound: true,
        lockedCount: 0,
        reviews: {},
        onAccept: () => {},
        onDecline: () => {},
        onOpen: () => {},
        onReview: () => {},
        onUpgrade: () => {},
        heading: false,
      }),
    );
    expectViewLink(html);

    const without = creator();
    const hidden = renderToStaticMarkup(
      createElement(Inbox, {
        lookup: () => without,
        pending: [{ creatorId: without.id, ago: "1h", message: "Want to collab?", title: "Cook together" }],
        accepted: [],
        outbound: [],
        revealInbound: true,
        lockedCount: 0,
        reviews: {},
        onAccept: () => {},
        onDecline: () => {},
        onOpen: () => {},
        onReview: () => {},
        onUpgrade: () => {},
      }),
    );
    expect(hidden).not.toContain("View on YouTube");
    expect(youtubeAnchors(hidden)).toHaveLength(0);
  });

  it("keeps a verified channel id on the creator card and drops a blank one", () => {
    expect(creatorFromMember("a", { channel: "@a", channelId: " UCabc " })?.channelId).toBe("UCabc");
    expect(creatorFromMember("b", { channel: "@b", channelId: "   " })?.channelId).toBeUndefined();
    expect(creatorFromMember("c", { channel: "@c" })?.channelId).toBeUndefined();
  });
});
