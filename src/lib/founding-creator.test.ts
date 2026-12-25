import { describe, expect, it } from "vitest";
import {
  FOUNDING_CREATOR_CUTOFF_MS,
  createdAtMs,
  foundingCreatorFromCreatedAt,
  isFoundingCreator,
} from "@/lib/founding-creator";

describe("createdAtMs", () => {
  it("reads a millisecond number, a Date, and a Firestore-style timestamp", () => {
    expect(createdAtMs(1_725_000_000_000)).toBe(1_725_000_000_000);
    expect(createdAtMs(new Date("2026-09-23T00:00:00.000Z"))).toBe(Date.parse("2026-09-23T00:00:00.000Z"));
    expect(createdAtMs({ toMillis: () => 1_725_000_000_123 })).toBe(1_725_000_000_123);
    expect(createdAtMs({ seconds: 1_725_000_000 })).toBe(1_725_000_000_000);
  });

  it("returns null for missing or unusable values", () => {
    expect(createdAtMs(undefined)).toBeNull();
    expect(createdAtMs(null)).toBeNull();
    expect(createdAtMs(0)).toBeNull();
    expect(createdAtMs("2026-09-23")).toBeNull();
  });
});

describe("isFoundingCreator", () => {
  it("includes the 2026 launch year and legacy profiles with no timestamp", () => {
    expect(isFoundingCreator(null)).toBe(true);
    expect(isFoundingCreator(Date.parse("2026-09-23T12:00:00.000Z"))).toBe(true);
    expect(isFoundingCreator(FOUNDING_CREATOR_CUTOFF_MS - 1)).toBe(true);
  });

  it("excludes joiners on or after 1 January 2027 UTC, and unknown (not yet loaded) timestamps", () => {
    expect(isFoundingCreator(FOUNDING_CREATOR_CUTOFF_MS)).toBe(false);
    expect(isFoundingCreator(Date.parse("2027-01-02T00:00:00.000Z"))).toBe(false);
    expect(isFoundingCreator(undefined)).toBe(false);
  });
});

describe("foundingCreatorFromCreatedAt", () => {
  it("treats a missing server timestamp as founding and a 2027 timestamp as not", () => {
    expect(foundingCreatorFromCreatedAt(undefined)).toBe(true);
    expect(foundingCreatorFromCreatedAt(null)).toBe(true);
    expect(foundingCreatorFromCreatedAt(Date.parse("2026-12-31T23:59:59.000Z"))).toBe(true);
    expect(foundingCreatorFromCreatedAt(FOUNDING_CREATOR_CUTOFF_MS)).toBe(false);
  });
});
