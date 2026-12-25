import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWK } from "jose";
import type { Plain } from "@/lib/server/firestore.server";

const store = new Map<string, Record<string, Plain>>();

vi.mock("@/lib/server/firestore.server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/firestore.server")>();
  return {
    ...actual,
    isStorageConfigured: () => true,
    firebaseProjectId: () => "demo-smash",
    getDocument: async (path: string) => (store.has(path) ? { ...store.get(path)! } : null),
    deleteDocuments: async (paths: string[]) => {
      for (const path of paths) store.delete(path);
    },
    queryPage: async (collectionId: string, where: { field: string; equals: Plain }, limit: number, startAfterId?: string | null) => {
      const prefix = `${collectionId}/`;
      const docs = [...store.entries()]
        .filter(([path, data]) => path.startsWith(prefix) && !path.slice(prefix.length).includes("/") && data[where.field] === where.equals)
        .map(([path, data]) => ({ id: path.slice(prefix.length), data: { ...data } }))
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      const start = startAfterId ? docs.findIndex((doc) => doc.id === startAfterId) + 1 : 0;
      const page = docs.slice(Math.max(0, start), Math.max(0, start) + limit);
      return { docs: page, nextId: page.length === limit ? page[page.length - 1]?.id ?? null : null };
    },
    queryArrayContainsPage: async (collectionId: string, field: string, value: string, limit: number, startAfterId?: string | null) => {
      const prefix = `${collectionId}/`;
      const docs = [...store.entries()]
        .filter(([path, data]) => {
          if (!path.startsWith(prefix) || path.slice(prefix.length).includes("/")) return false;
          const list = data[field];
          return Array.isArray(list) && list.includes(value);
        })
        .map(([path, data]) => ({ id: path.slice(prefix.length), data: { ...data } }))
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      const start = startAfterId ? docs.findIndex((doc) => doc.id === startAfterId) + 1 : 0;
      const page = docs.slice(Math.max(0, start), Math.max(0, start) + limit);
      return { docs: page, nextId: page.length === limit ? page[page.length - 1]?.id ?? null : null };
    },
    listDocumentsAt: async (parentPath: string, collectionId: string) => {
      const prefix = parentPath ? `${parentPath}/${collectionId}/` : `${collectionId}/`;
      const docs = [...store.entries()]
        .filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes("/"))
        .map(([path, data]) => ({ id: path.slice(prefix.length), data: { ...data } }));
      return { docs, nextPageToken: null };
    },
  };
});

const { handleAccountDeleteRequest, wipeUserAccount } = await import("@/lib/server/account-delete.server");
const { setFirebaseKeysForTests } = await import("@/lib/server/firebase-auth.server");

let privateKey: CryptoKey;

async function tokenFor(uid: string) {
  return new SignJWT({ email: `${uid}@example.com`, email_verified: true, auth_time: Math.floor(Date.now() / 1000) })
    .setProtectedHeader({ alg: "RS256", kid: "k" })
    .setIssuer("https://securetoken.google.com/demo-smash")
    .setAudience("demo-smash")
    .setSubject(uid)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(privateKey);
}

function seed() {
  store.clear();
  store.set("users/alice", { uid: "alice", channel: "@alice", verifiedChannelId: "UCalice", channelId: "UCalice" });
  store.set("users/bob", { uid: "bob", channel: "@bob", verifiedChannelId: "UCbob", channelId: "UCbob" });
  store.set("channels/UCalice", { channelId: "UCalice", channel: "@alice", uid: "alice" });
  store.set("channels/UCbob", { channelId: "UCbob", channel: "@bob", uid: "bob" });
  store.set("entitlements/UCalice", { channelId: "UCalice", plusUntil: 9e12, customerId: "cus_a" });
  store.set("entitlements/UCbob", { channelId: "UCbob", plusUntil: 9e12 });
  store.set("pitchUsage/alice", { day: "2026-12-25", count: 2 });
  store.set("pitchUsage/bob", { day: "2026-12-25", count: 1 });
  store.set("swipes/alice_bob", { from: "alice", to: "bob", direction: "pitch" });
  store.set("swipes/bob_alice", { from: "bob", to: "alice", direction: "pitch" });
  store.set("swipes/bob_carol", { from: "bob", to: "carol", direction: "pass" });
  store.set("matches/alice_bob", { users: ["alice", "bob"] });
  store.set("matches/alice_bob/messages/m1", { from: "alice", text: "hi" });
  store.set("matches/bob_carol", { users: ["bob", "carol"] });
  store.set("referralCodes/alice", { code: "alice", channelId: "UCalice" });
  store.set("referralRewards/alice", { invites: 1, plusUntil: 9e12 });
  store.set("referralClaims/UCalice", { code: "bob" });
  store.set("stripeSessions/cs_test_alice", { sessionId: "cs_test_alice", channelId: "UCalice" });
  store.set("stripeSessions/cs_test_bob", { sessionId: "cs_test_bob", channelId: "UCbob" });
}

beforeAll(async () => {
  const pair = await generateKeyPair("RS256", { extractable: true });
  privateKey = pair.privateKey;
  const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: "k", alg: "RS256", use: "sig" };
  setFirebaseKeysForTests(createLocalJWKSet({ keys: [jwk] }));
});
afterAll(() => setFirebaseKeysForTests(null));
beforeEach(seed);

describe("wipeUserAccount", () => {
  it("deletes the signed-in creator's records and leaves everyone else alone", async () => {
    await wipeUserAccount("alice");
    expect(store.has("users/alice")).toBe(false);
    expect(store.has("channels/UCalice")).toBe(false);
    expect(store.has("entitlements/UCalice")).toBe(false);
    expect(store.has("pitchUsage/alice")).toBe(false);
    expect(store.has("swipes/alice_bob")).toBe(false);
    expect(store.has("swipes/bob_alice")).toBe(false);
    expect(store.has("matches/alice_bob")).toBe(false);
    expect(store.has("matches/alice_bob/messages/m1")).toBe(false);
    expect(store.has("referralCodes/alice")).toBe(false);
    expect(store.has("referralRewards/alice")).toBe(false);
    expect(store.has("referralClaims/UCalice")).toBe(false);
    expect(store.has("stripeSessions/cs_test_alice")).toBe(false);

    expect(store.has("users/bob")).toBe(true);
    expect(store.has("channels/UCbob")).toBe(true);
    expect(store.has("entitlements/UCbob")).toBe(true);
    expect(store.has("pitchUsage/bob")).toBe(true);
    expect(store.has("swipes/bob_carol")).toBe(true);
    expect(store.has("matches/bob_carol")).toBe(true);
    expect(store.has("stripeSessions/cs_test_bob")).toBe(true);
  });
});

describe("POST /api/account/delete", () => {
  it("requires a signed-in user and the DELETE confirmation", async () => {
    const anon = await handleAccountDeleteRequest(
      new Request("http://localhost/api/account/delete", { method: "POST", body: JSON.stringify({ confirm: "DELETE" }) }),
    );
    expect(anon.status).toBe(401);

    const token = await tokenFor("alice");
    const missing = await handleAccountDeleteRequest(
      new Request("http://localhost/api/account/delete", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "please" }),
      }),
    );
    expect(missing.status).toBe(400);
    expect(store.has("users/alice")).toBe(true);
  });

  it("wipes only the authenticated user's data", async () => {
    const token = await tokenFor("alice");
    const res = await handleAccountDeleteRequest(
      new Request("http://localhost/api/account/delete", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(store.has("users/alice")).toBe(false);
    expect(store.has("users/bob")).toBe(true);
  });
});
