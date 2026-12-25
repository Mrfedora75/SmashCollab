import { beforeAll, describe, expect, it, vi } from "vitest";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWK } from "jose";
import type { Plain } from "@/lib/server/firestore.server";

vi.mock("@/lib/server/firestore.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/firestore.server")>()),
  isStorageConfigured: () => true,
  firebaseProjectId: () => "demo-smash",
}));

const { handleMembersRequest } = await import("@/lib/server/members.server");
const { channelAudience } = await import("@/lib/server/public-profile.server");
const { setFirebaseKeysForTests } = await import("@/lib/server/firebase-auth.server");
let key: CryptoKey;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256", { extractable: true });
  key = pair.privateKey;
  const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: "k", alg: "RS256", use: "sig" };
  setFirebaseKeysForTests(createLocalJWKSet({ keys: [jwk] }));
});

const token = (uid: string) =>
  new SignJWT({ email_verified: true, auth_time: Math.floor(Date.now() / 1000) })
    .setProtectedHeader({ alg: "RS256", kid: "k" })
    .setIssuer("https://securetoken.google.com/demo-smash")
    .setAudience("demo-smash")
    .setSubject(uid)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);

describe("GET /api/members", () => {
  it("requires sign-in, pages, and returns only public profiles with public fields", async () => {
    const docs: { id: string; data: Record<string, Plain> }[] = [
      { id: "me", data: { channel: "@me", ageConfirmed: true, verifiedChannelId: "UCme" } },
      { id: "pub", data: { channel: "@pub", ageConfirmed: true, verifiedChannelId: "UCpub", email: "x@y.z", uid: "pub", subsVerifiedAt: 1 } },
      { id: "unverified", data: { channel: "@u", ageConfirmed: true } },
    ];
    const query = vi.fn(async (_c: string, _w: unknown, limit: number) => ({ docs, nextId: limit === docs.length ? "unverified" : null }));
    const readChannel = vi.fn(async () => null);
    expect((await handleMembersRequest(new Request("http://x/api/members"), query, readChannel)).status).toBe(401);
    const res = await handleMembersRequest(
      new Request("http://x/api/members?limit=999", { headers: { Authorization: `Bearer ${await token("me")}` } }),
      query,
      readChannel,
    );
    const body = (await res.json()) as { members: Record<string, unknown>[] };
    expect(query.mock.calls[0][2]).toBe(50);
    expect(body.members).toEqual([
      {
        id: "pub",
        channel: "@pub",
        channelId: "UCpub",
        subscriberCount: null,
        subscribersKnown: false,
        subscribersHidden: false,
        avgViews: null,
        foundingCreator: true,
      },
    ]);
  });

  it("shows the server channel record instead of a client-written handle", async () => {
    const docs = [
      {
        id: "pub",
        data: {
          channel: "@spoofed",
          channelId: "UCspoof",
          avgViews: 999_999,
          subscriberCount: 5,
          ageConfirmed: true,
          verifiedChannelId: "UCpub",
        },
      },
    ];
    const query = vi.fn(async () => ({ docs, nextId: null }));
    const readChannel = vi.fn(async () => ({
      channelId: "UCpub",
      channel: "@real",
      email: null,
      subscriberCount: 40,
      subscribersKnown: true,
      subscribersHidden: false,
      avgViews: 12,
      uid: "pub",
    }));
    const res = await handleMembersRequest(
      new Request("http://x/api/members", { headers: { Authorization: `Bearer ${await token("me")}` } }),
      query,
      readChannel,
    );
    const body = (await res.json()) as { members: Record<string, unknown>[] };
    expect(body.members).toEqual([
      {
        id: "pub",
        channel: "@real",
        channelId: "UCpub",
        subscriberCount: 40,
        subscribersKnown: true,
        subscribersHidden: false,
        avgViews: 12,
        foundingCreator: true,
      },
    ]);
    expect(JSON.stringify(body)).not.toContain("spoofed");
    expect(JSON.stringify(body)).not.toContain("999");
  });

  it("leaves out members who paused collabs", async () => {
    const docs: { id: string; data: Record<string, Plain> }[] = [
      { id: "paused", data: { channel: "@p", ageConfirmed: true, verifiedChannelId: "UCp", paused: true } },
      { id: "active", data: { channel: "@a", ageConfirmed: true, verifiedChannelId: "UCa", paused: false } },
    ];
    const query = vi.fn(async () => ({ docs, nextId: null }));
    const readChannel = vi.fn(async (channelId: string) => ({
      channelId,
      channel: channelId === "UCp" ? "@p" : "@a",
      email: null,
      subscriberCount: 1,
      subscribersKnown: true,
      subscribersHidden: false,
      avgViews: 1,
      uid: channelId === "UCp" ? "paused" : "active",
    }));
    const res = await handleMembersRequest(
      new Request("http://x/api/members", { headers: { Authorization: `Bearer ${await token("me")}` } }),
      query,
      readChannel,
    );
    const body = (await res.json()) as { members: Record<string, unknown>[] };
    expect(body.members.map((m) => m.id)).toEqual(["active"]);
    // Paused profiles are skipped before their channel record is even read.
    expect(readChannel).toHaveBeenCalledTimes(1);
    expect(readChannel).toHaveBeenCalledWith("UCa");
  });

  it("passes a real zero, a hidden count, and never-fetched statistics through as different values", async () => {
    const docs = [
      { id: "zero", data: { channel: "@spoof", subscriberCount: 9, avgViews: 999, ageConfirmed: true, verifiedChannelId: "UCzero" } },
      { id: "hidden", data: { channel: "@spoof", subscriberCount: 9, avgViews: 999, ageConfirmed: true, verifiedChannelId: "UChidden" } },
      { id: "none", data: { channel: "@spoof", subscriberCount: 9, avgViews: 999, ageConfirmed: true, verifiedChannelId: "UCnone" } },
    ];
    const query = vi.fn(async () => ({ docs, nextId: null }));
    const readChannel = vi.fn(async (channelId: string) => {
      if (channelId === "UCzero") {
        return {
          channelId,
          channel: "@zero",
          email: null,
          subscriberCount: 0,
          subscribersKnown: true,
          subscribersHidden: false,
          avgViews: 0,
          uid: "zero",
        };
      }
      if (channelId === "UChidden") {
        return {
          channelId,
          channel: "@hidden",
          email: null,
          subscriberCount: null,
          subscribersKnown: false,
          subscribersHidden: true,
          avgViews: 80,
          uid: "hidden",
        };
      }
      return {
        channelId,
        channel: "@none",
        email: null,
        subscriberCount: null,
        subscribersKnown: false,
        subscribersHidden: false,
        avgViews: null,
        uid: "none",
      };
    });
    const res = await handleMembersRequest(
      new Request("http://x/api/members", { headers: { Authorization: `Bearer ${await token("me")}` } }),
      query,
      readChannel,
    );
    const body = (await res.json()) as { members: Record<string, unknown>[] };
    expect(body.members).toEqual([
      {
        id: "zero",
        channel: "@zero",
        channelId: "UCzero",
        subscriberCount: 0,
        subscribersKnown: true,
        subscribersHidden: false,
        avgViews: 0,
        foundingCreator: true,
      },
      {
        id: "hidden",
        channel: "@hidden",
        channelId: "UChidden",
        subscriberCount: null,
        subscribersKnown: false,
        subscribersHidden: true,
        avgViews: 80,
        foundingCreator: true,
      },
      {
        id: "none",
        channel: "@none",
        channelId: "UCnone",
        subscriberCount: null,
        subscribersKnown: false,
        subscribersHidden: false,
        avgViews: null,
        foundingCreator: true,
      },
    ]);
    expect(JSON.stringify(body)).not.toContain("spoof");
    expect(JSON.stringify(body)).not.toContain("999");
  });

  it("marks a 2026 join as Founding Creator and a 2027 join as not", async () => {
    const docs = [
      { id: "early", data: { channel: "@early", ageConfirmed: true, verifiedChannelId: "UCearly", createdAt: Date.parse("2026-10-01T00:00:00.000Z") } },
      { id: "later", data: { channel: "@later", ageConfirmed: true, verifiedChannelId: "UClater", createdAt: Date.parse("2027-02-01T00:00:00.000Z") } },
    ];
    const query = vi.fn(async () => ({ docs, nextId: null }));
    const readChannel = vi.fn(async (channelId: string) => ({
      channelId,
      channel: channelId === "UCearly" ? "@early" : "@later",
      email: null,
      subscriberCount: 10,
      subscribersKnown: true,
      subscribersHidden: false,
      avgViews: 4,
      uid: channelId === "UCearly" ? "early" : "later",
    }));
    const res = await handleMembersRequest(
      new Request("http://x/api/members", { headers: { Authorization: `Bearer ${await token("me")}` } }),
      query,
      readChannel,
    );
    const body = (await res.json()) as { members: { id: string; foundingCreator?: boolean; createdAt?: unknown }[] };
    expect(body.members.map((member) => [member.id, member.foundingCreator])).toEqual([
      ["early", true],
      ["later", false],
    ]);
    expect(body.members.every((member) => member.createdAt === undefined)).toBe(true);
  });
});

describe("channelAudience", () => {
  it("keeps a public 0, treats a stored null as hidden, and treats a missing field as never fetched", () => {
    expect(channelAudience({ subscriberCount: 0, avgViews: 0 })).toEqual({
      subscriberCount: 0,
      subscribersKnown: true,
      subscribersHidden: false,
      avgViews: 0,
    });
    expect(channelAudience({ subscriberCount: null, avgViews: 80 })).toEqual({
      subscriberCount: null,
      subscribersKnown: false,
      subscribersHidden: true,
      avgViews: 80,
    });
    expect(channelAudience({ subscriberCount: null, subscribersHidden: false, avgViews: 80 })).toEqual({
      subscriberCount: null,
      subscribersKnown: false,
      subscribersHidden: false,
      avgViews: 80,
    });
    expect(channelAudience({ channel: "@x" })).toEqual({
      subscriberCount: null,
      subscribersKnown: false,
      subscribersHidden: false,
      avgViews: null,
    });
    expect(channelAudience({ subscribersHidden: true, subscriberCount: 1100, avgViews: 4 })).toEqual({
      subscriberCount: null,
      subscribersKnown: false,
      subscribersHidden: true,
      avgViews: 4,
    });
  });
});
