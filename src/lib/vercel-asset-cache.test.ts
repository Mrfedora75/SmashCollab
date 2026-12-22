import { describe, expect, it } from "vitest";
import {
  HTML_CACHE_CONTROL,
  MISSING_ASSET_CACHE_CONTROL,
  MISSING_ASSET_SRC,
  patchVercelAssetCache,
  type VercelBuildConfig,
} from "@/lib/vercel-asset-cache";

const SAMPLE: VercelBuildConfig = {
  version: 3,
  routes: [
    { src: "/assets(.*)", headers: { "cache-control": "public,max-age=31536000,immutable" }, continue: true },
    { handle: "filesystem" },
    { src: "/(.*)", dest: "/__server" },
  ],
};

describe("patchVercelAssetCache", () => {
  it("returns a no-store 404 for missing hashed assets instead of cached HTML", () => {
    const patched = patchVercelAssetCache(SAMPLE);
    const filesystemIndex = patched.routes?.findIndex((route) => route.handle === "filesystem") ?? -1;
    expect(filesystemIndex).toBeGreaterThan(-1);
    expect(patched.routes?.[filesystemIndex + 1]).toEqual({
      src: MISSING_ASSET_SRC,
      status: 404,
      headers: { "cache-control": MISSING_ASSET_CACHE_CONTROL },
    });
  });

  it("pins the HTML fallback so a document cannot keep an old deploy's chunks", () => {
    const patched = patchVercelAssetCache(SAMPLE);
    const fallback = patched.routes?.find((route) => route.src === "/(.*)" && route.dest);
    expect(fallback?.headers?.["cache-control"]).toBe(HTML_CACHE_CONTROL);
  });

  it("is idempotent", () => {
    const once = patchVercelAssetCache(SAMPLE);
    const twice = patchVercelAssetCache(once);
    expect(twice.routes?.filter((route) => route.src === MISSING_ASSET_SRC && route.status === 404)).toHaveLength(1);
  });
});
