/**
 * Durable server-side storage in Firestore, used for billing entitlements,
 * Stripe session idempotency, and referral rewards.
 *
 * Talks to the Firestore REST API with a Google service account (signed with
 * `jose`) instead of `firebase-admin`, so the Vercel function stays small and
 * there is no gRPC bundling. Service-account writes bypass Firestore security
 * rules; `firestore.rules` denies every client read/write on these server-only
 * collections.
 *
 * Needs env `FIREBASE_SERVICE_ACCOUNT`: the service-account JSON key for the
 * `smash-collab` Firebase project (raw JSON or base64-encoded JSON).
 */
import { SignJWT, importPKCS8 } from "jose";
import { env } from "@/lib/env.server";

type ServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
};

export class StorageNotConfiguredError extends Error {
  constructor() {
    super("Durable storage is not configured (FIREBASE_SERVICE_ACCOUNT is missing or invalid).");
    this.name = "StorageNotConfiguredError";
  }
}

let cachedAccount: ServiceAccount | null | undefined;

function readServiceAccount(): ServiceAccount | null {
  if (cachedAccount !== undefined) return cachedAccount;
  const raw = env("FIREBASE_SERVICE_ACCOUNT");
  cachedAccount = null;
  if (!raw) return null;
  const candidates = [raw];
  if (!raw.startsWith("{")) {
    try {
      candidates.push(Buffer.from(raw, "base64").toString("utf8"));
    } catch {
      // not base64
    }
  }
  for (const text of candidates) {
    try {
      const parsed = JSON.parse(text) as Partial<ServiceAccount>;
      if (parsed.client_email && parsed.private_key) {
        cachedAccount = {
          project_id: parsed.project_id || env("VITE_FIREBASE_PROJECT_ID") || "",
          client_email: parsed.client_email,
          private_key: parsed.private_key.replace(/\\n/g, "\n"),
          token_uri: parsed.token_uri,
        };
        if (!cachedAccount.project_id) cachedAccount = null;
        break;
      }
    } catch {
      // try next candidate
    }
  }
  return cachedAccount;
}

export function isStorageConfigured(): boolean {
  return readServiceAccount() != null;
}

/** Firebase project id (for verifying Firebase Auth ID tokens). */
export function firebaseProjectId(): string | null {
  return readServiceAccount()?.project_id || env("VITE_FIREBASE_PROJECT_ID") || null;
}

let tokenCache: { token: string; exp: number } | null = null;

async function accessToken(account: ServiceAccount): Promise<string> {
  if (tokenCache && tokenCache.exp - 60_000 > Date.now()) return tokenCache.token;
  const tokenUri = account.token_uri || "https://oauth2.googleapis.com/token";
  const key = await importPKCS8(account.private_key, "RS256");
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/datastore" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(account.client_email)
    .setSubject(account.client_email)
    .setAudience(tokenUri)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);
  const res = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!res.ok || !data.access_token) throw new Error(`Google token exchange failed (${res.status}).`);
  tokenCache = { token: data.access_token, exp: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return data.access_token;
}

const CUSTOM_TOKEN_AUDIENCE =
  "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit";

/**
 * Firebase Auth custom token for `uid`, signed locally with the service-account
 * key (the same format firebase-admin's createCustomToken produces). The browser
 * exchanges it with signInWithCustomToken; it is only valid for one hour and
 * only for that exchange. Throws StorageNotConfiguredError when no key is set.
 */
export async function signFirebaseCustomToken(uid: string): Promise<string> {
  if (!uid || uid.length > 128) throw new Error("Invalid uid.");
  const acct = account();
  const key = await importPKCS8(acct.private_key, "RS256");
  return new SignJWT({ uid })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(acct.client_email)
    .setSubject(acct.client_email)
    .setAudience(CUSTOM_TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);
}

function account(): ServiceAccount {
  const acct = readServiceAccount();
  if (!acct) throw new StorageNotConfiguredError();
  return acct;
}

function databaseRoot(acct: ServiceAccount): string {
  return `projects/${acct.project_id}/databases/(default)/documents`;
}

// ---- value encoding -------------------------------------------------------

export type Plain = string | number | boolean | null | Plain[] | { [key: string]: Plain };
type FsValue = Record<string, unknown>;

function encode(value: Plain): FsValue {
  if (value === null) return { nullValue: null };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  return { mapValue: { fields: encodeFields(value) } };
}

function encodeFields(obj: Record<string, Plain>): Record<string, FsValue> {
  const out: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(obj)) out[k] = encode(v);
  return out;
}

function decode(value: FsValue | undefined): Plain {
  if (!value) return null;
  if ("stringValue" in value) return String(value.stringValue);
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("booleanValue" in value) return Boolean(value.booleanValue);
  if ("timestampValue" in value) return Date.parse(String(value.timestampValue));
  if ("arrayValue" in value) {
    const values = ((value.arrayValue as { values?: FsValue[] })?.values ?? []).map(decode);
    return values;
  }
  if ("mapValue" in value) {
    return decodeFields((value.mapValue as { fields?: Record<string, FsValue> })?.fields ?? {});
  }
  return null;
}

function decodeFields(fields: Record<string, FsValue>): Record<string, Plain> {
  const out: Record<string, Plain> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = decode(v);
  return out;
}

/** Firestore document ids cannot contain "/" and must not be "." or "..". */
export function safeDocId(id: string): string {
  const cleaned = id.trim().replace(/\//g, "_").slice(0, 200);
  if (!cleaned || cleaned === "." || cleaned === "..") throw new Error("Invalid document id.");
  return cleaned;
}

// ---- operations -----------------------------------------------------------

export async function getDocument(path: string, transaction?: string): Promise<Record<string, Plain> | null> {
  const acct = account();
  const token = await accessToken(acct);
  const query = transaction ? `?transaction=${encodeURIComponent(transaction)}` : "";
  const res = await fetch(`https://firestore.googleapis.com/v1/${databaseRoot(acct)}/${path}${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore read failed (${res.status}).`);
  const data = (await res.json()) as { fields?: Record<string, FsValue> };
  return decodeFields(data.fields ?? {});
}

export type Write = {
  path: string;
  /** Only these fields are written (merge). */
  fields: Record<string, Plain>;
  /** Atomic server-side transforms applied after `fields`. */
  increment?: Record<string, number>;
  maximum?: Record<string, number>;
  /** Fields set to the commit's server time (a Firestore timestamp, like serverTimestamp()). */
  serverTime?: string[];
  /**
   * "absent" = fail the whole commit if the document already exists.
   * "exists" = fail the whole commit if the document does not exist (never create it).
   */
  precondition?: "absent" | "exists";
};

export class TransactionAbortedError extends Error {
  constructor() {
    super("Firestore transaction was aborted (contention).");
    this.name = "TransactionAbortedError";
  }
}

export class PreconditionFailedError extends Error {
  constructor() {
    super("Firestore precondition failed.");
    this.name = "PreconditionFailedError";
  }
}

/** Atomic multi-document commit. Throws PreconditionFailedError on a failed precondition. */
export async function commit(writes: Write[], transaction?: string): Promise<void> {
  const acct = account();
  const token = await accessToken(acct);
  const root = databaseRoot(acct);
  const body = {
    writes: writes.map((write) => {
      const name = `${root}/${write.path}`;
      const updateTransforms: Record<string, unknown>[] = [];
      for (const [fieldPath, by] of Object.entries(write.increment ?? {})) {
        updateTransforms.push({ fieldPath, increment: encode(Math.trunc(by)) });
      }
      for (const [fieldPath, value] of Object.entries(write.maximum ?? {})) {
        updateTransforms.push({ fieldPath, maximum: encode(Math.trunc(value)) });
      }
      for (const fieldPath of write.serverTime ?? []) {
        updateTransforms.push({ fieldPath, setToServerValue: "REQUEST_TIME" });
      }
      return {
        update: { name, fields: encodeFields(write.fields) },
        updateMask: { fieldPaths: Object.keys(write.fields).map((f) => `\`${f}\``) },
        ...(updateTransforms.length ? { updateTransforms } : {}),
        ...(write.precondition === "absent" ? { currentDocument: { exists: false } } : {}),
        ...(write.precondition === "exists" ? { currentDocument: { exists: true } } : {}),
      };
    }),
    ...(transaction ? { transaction } : {}),
  };
  const res = await fetch(`https://firestore.googleapis.com/v1/${root}:commit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return;
  const err = (await res.json().catch(() => ({}))) as { error?: { status?: string } };
  if (err.error?.status === "ABORTED") throw new TransactionAbortedError();
  if (err.error?.status === "NOT_FOUND" && writes.some((write) => write.precondition === "exists")) {
    throw new PreconditionFailedError();
  }
  if (res.status === 409 || err.error?.status === "ALREADY_EXISTS" || err.error?.status === "FAILED_PRECONDITION") {
    throw new PreconditionFailedError();
  }
  throw new Error(`Firestore write failed (${res.status}).`);
}

async function beginTransaction(): Promise<string> {
  const acct = account();
  const token = await accessToken(acct);
  const res = await fetch(`https://firestore.googleapis.com/v1/${databaseRoot(acct)}:beginTransaction`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ options: { readWrite: {} } }),
  });
  const data = (await res.json().catch(() => ({}))) as { transaction?: string };
  if (!res.ok || !data.transaction) throw new Error(`Firestore transaction failed to start (${res.status}).`);
  return data.transaction;
}

async function rollback(transaction: string): Promise<void> {
  try {
    const acct = account();
    const token = await accessToken(acct);
    await fetch(`https://firestore.googleapis.com/v1/${databaseRoot(acct)}:rollback`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ transaction }),
    });
  } catch {
    // best effort
  }
}

export type TransactionContext = {
  get: (path: string) => Promise<Record<string, Plain> | null>;
};

/**
 * Read-write transaction: `body` reads through `tx.get` (documents are locked
 * until commit) and returns the writes to commit plus a result. Retried on
 * contention. If `body` throws, the transaction is rolled back and the error
 * is rethrown.
 */
export async function runTransaction<T>(
  body: (tx: TransactionContext) => Promise<{ writes: Write[]; result: T }>,
  attempts = 4,
): Promise<T> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const transaction = await beginTransaction();
    let planned: { writes: Write[]; result: T };
    try {
      planned = await body({ get: (path) => getDocument(path, transaction) });
    } catch (error) {
      await rollback(transaction);
      throw error;
    }
    try {
      if (planned.writes.length === 0) {
        await rollback(transaction);
        return planned.result;
      }
      await commit(planned.writes, transaction);
      return planned.result;
    } catch (error) {
      lastError = error;
      if (!(error instanceof TransactionAbortedError)) throw error;
    }
  }
  throw lastError ?? new TransactionAbortedError();
}

/**
 * One page of a collection where `field == value`, ordered by document id.
 * Returns the page and the id to pass as `startAfterId` for the next page (null at the end).
 */
export async function queryPage(
  collectionId: string,
  where: { field: string; equals: Plain },
  limit: number,
  startAfterId?: string | null,
): Promise<{ docs: { id: string; data: Record<string, Plain> }[]; nextId: string | null }> {
  const acct = account();
  const token = await accessToken(acct);
  const root = databaseRoot(acct);
  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId }],
    where: { fieldFilter: { field: { fieldPath: where.field }, op: "EQUAL", value: encode(where.equals) } },
    orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }],
    limit,
  };
  if (startAfterId) {
    structuredQuery.startAt = {
      values: [{ referenceValue: `${root}/${collectionId}/${safeDocId(startAfterId)}` }],
      before: false,
    };
  }
  const res = await fetch(`https://firestore.googleapis.com/v1/${root}:runQuery`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery }),
  });
  if (!res.ok) throw new Error(`Firestore query failed (${res.status}).`);
  const rows = (await res.json()) as { document?: { name: string; fields?: Record<string, FsValue> } }[];
  const docs = rows.flatMap((row) =>
    row.document ? [{ id: row.document.name.split("/").pop() ?? "", data: decodeFields(row.document.fields ?? {}) }] : [],
  );
  return { docs, nextId: docs.length === limit ? docs[docs.length - 1].id : null };
}

/**
 * One page of documents in a collection. `parentPath` is empty for a top-level
 * collection, or a document path such as `matches/alice_bob` for a subcollection.
 */
export async function listDocumentsAt(
  parentPath: string,
  collectionId: string,
  pageSize: number,
  pageToken?: string | null,
): Promise<{ docs: { id: string; data: Record<string, Plain> }[]; nextPageToken: string | null }> {
  const acct = account();
  const token = await accessToken(acct);
  const params = new URLSearchParams({ pageSize: String(pageSize) });
  if (pageToken) params.set("pageToken", pageToken);
  const prefix = parentPath ? `${databaseRoot(acct)}/${parentPath}` : databaseRoot(acct);
  const res = await fetch(`https://firestore.googleapis.com/v1/${prefix}/${collectionId}?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Firestore list failed (${res.status}).`);
  const data = (await res.json()) as { documents?: { name: string; fields?: Record<string, FsValue> }[]; nextPageToken?: string };
  return {
    docs: (data.documents ?? []).map((d) => ({ id: d.name.split("/").pop() ?? "", data: decodeFields(d.fields ?? {}) })),
    nextPageToken: data.nextPageToken ?? null,
  };
}

/** One page of every document in a top-level collection (admin scripts). */
export async function listDocumentsPage(
  collectionId: string,
  pageSize: number,
  pageToken?: string | null,
): Promise<{ docs: { id: string; data: Record<string, Plain> }[]; nextPageToken: string | null }> {
  return listDocumentsAt("", collectionId, pageSize, pageToken);
}

/**
 * One page of a collection where `field` array-contains `value`, ordered by document id.
 * Used to find matches a creator belongs to (`users` array-contains uid).
 */
export async function queryArrayContainsPage(
  collectionId: string,
  field: string,
  value: string,
  limit: number,
  startAfterId?: string | null,
): Promise<{ docs: { id: string; data: Record<string, Plain> }[]; nextId: string | null }> {
  const acct = account();
  const token = await accessToken(acct);
  const root = databaseRoot(acct);
  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId }],
    where: { fieldFilter: { field: { fieldPath: field }, op: "ARRAY_CONTAINS", value: encode(value) } },
    orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }],
    limit,
  };
  if (startAfterId) {
    structuredQuery.startAt = {
      values: [{ referenceValue: `${root}/${collectionId}/${safeDocId(startAfterId)}` }],
      before: false,
    };
  }
  const res = await fetch(`https://firestore.googleapis.com/v1/${root}:runQuery`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery }),
  });
  if (!res.ok) throw new Error(`Firestore query failed (${res.status}).`);
  const rows = (await res.json()) as { document?: { name: string; fields?: Record<string, FsValue> } }[];
  const docs = rows.flatMap((row) =>
    row.document ? [{ id: row.document.name.split("/").pop() ?? "", data: decodeFields(row.document.fields ?? {}) }] : [],
  );
  return { docs, nextId: docs.length === limit ? docs[docs.length - 1].id : null };
}

/** Delete documents by path. Missing documents are ignored. Chunked to stay under Firestore's commit limit. */
export async function deleteDocuments(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const acct = account();
  const token = await accessToken(acct);
  const root = databaseRoot(acct);
  for (let i = 0; i < paths.length; i += 400) {
    const chunk = paths.slice(i, i + 400);
    const res = await fetch(`https://firestore.googleapis.com/v1/${root}:commit`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        writes: chunk.map((path) => ({ delete: `${root}/${path}` })),
      }),
    });
    if (!res.ok) throw new Error(`Firestore delete failed (${res.status}).`);
  }
}

/**
 * Count documents in a top-level collection with a server-side aggregation (no documents are read back).
 * `since` (ms) limits to docs whose `field` timestamp is >= since.
 */
export async function countDocuments(collectionId: string, filter?: { field: string; sinceMs: number }): Promise<number> {
  const acct = account();
  const token = await accessToken(acct);
  const root = databaseRoot(acct);
  const structuredQuery: Record<string, unknown> = { from: [{ collectionId }] };
  if (filter) {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: filter.field },
        op: "GREATER_THAN_OR_EQUAL",
        value: { timestampValue: new Date(filter.sinceMs).toISOString() },
      },
    };
  }
  const res = await fetch(`https://firestore.googleapis.com/v1/${root}:runAggregationQuery`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ structuredAggregationQuery: { structuredQuery, aggregations: [{ alias: "n", count: {} }] } }),
  });
  if (!res.ok) throw new Error(`Firestore count failed (${res.status}).`);
  const rows = (await res.json()) as { result?: { aggregateFields?: { n?: { integerValue?: string } } } }[];
  return Number(rows[0]?.result?.aggregateFields?.n?.integerValue ?? 0);
}
