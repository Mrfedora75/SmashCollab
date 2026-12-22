import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FounderBio, FOUNDER_YOUTUBE_HREF, FOUNDER_YOUTUBE_NAME } from "@/components/marketing/founder-bio";

describe("FounderBio", () => {
  it("shows the approved founder copy and a new-tab YouTube link", () => {
    const html = renderToStaticMarkup(createElement(FounderBio));

    expect(html).toContain("Who built this");
    expect(html).toContain("Built by a small YouTuber, for small YouTubers");
    expect(html).toContain("Scott Morton (Mr. Fedora)");
    expect(html).toContain("over 14 years");
    expect(html).toContain("without paywalls, spam, or hoops to jump through");
    expect(html).toContain(`href="${FOUNDER_YOUTUBE_HREF}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain(FOUNDER_YOUTUBE_NAME);
    expect(html).toContain("opens in a new tab");
  });

  it("is included on the public landing page and the info page", () => {
    const landing = readFileSync(new URL("./landing.tsx", import.meta.url), "utf8");
    const info = readFileSync(new URL("../../routes/info.tsx", import.meta.url), "utf8");
    expect(landing).toContain("<FounderBio");
    expect(info).toContain("<FounderBio");
  });
});
