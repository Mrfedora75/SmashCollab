/**
 * Self-serve account deletion. The browser cannot delete matches, messages,
 * inbound swipes, or server-only billing/YouTube records (firestore.rules), so
 * this handler authenticates the Firebase ID token and wipes that user's data
 * with the service account. The Firebase Auth user is deleted in the browser
 * afterwards (`deleteUser`), which is why this route leaves Auth alone.
 */
import { referralCode } from "@/lib/referrals";
import { requestFirebaseUser } from "@/lib/server/firebase-auth.server";
import {
  deleteDocuments,
  getDocument,
  isStorageConfigured,
  listDocumentsAt,
  queryArrayContainsPage,
  queryPage,
  safeDocId,
  type Plain,
} from "@/lib/server/firestore.server";
import { channelPath, userPath } from "@/lib/server/public-profile.server";

const PAGE = 100;
const noStore = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: noStore });
}

function str(value: Plain | undefined): string | null {
  return typeof value === "string" && value ? value : null;
}

async function collectQuery(
  collectionId: string,
  field: string,
  equals: string,
): Promise<string[]> {
  const ids: string[] = [];
  let startAfter: string | null = null;
  for (;;) {
    const page = await queryPage(collectionId, { field, equals }, PAGE, startAfter);
    for (const doc of page.docs) ids.push(`${collectionId}/${doc.id}`);
    if (!page.nextId) break;
    startAfter = page.nextId;
  }
  return ids;
}

async function collectMatches(uid: string): Promise<string[]> {
  const ids: string[] = [];
  let startAfter: string | null = null;
  for (;;) {
    const page = await queryArrayContainsPage("matches", "users", uid, PAGE, startAfter);
    for (const doc of page.docs) ids.push(doc.id);
    if (!page.nextId) break;
    startAfter = page.nextId;
  }
  return ids;
}

async function collectMessages(matchId: string): Promise<string[]> {
  const paths: string[] = [];
  let pageToken: string | null = null;
  for (;;) {
    const page = await listDocumentsAt(`matches/${safeDocId(matchId)}`, "messages", PAGE, pageToken);
    for (const doc of page.docs) paths.push(`matches/${safeDocId(matchId)}/messages/${doc.id}`);
    if (!page.nextPageToken) break;
    pageToken = page.nextPageToken;
  }
  return paths;
}

async function collectStripeSessions(channelId: string): Promise<string[]> {
  return collectQuery("stripeSessions", "channelId", channelId);
}

/**
 * Remove every Smash Collab record tied to this Firebase uid (and the YouTube
 * channel bound to it). Safe to retry: missing documents are skipped.
 */
export async function wipeUserAccount(uid: string): Promise<void> {
  const profile = await getDocument(userPath(uid));
  const channelIds = new Set<string>();
  const handles = new Set<string>();

  const verified = str(profile?.verifiedChannelId) ?? str(profile?.channelId);
  if (verified) channelIds.add(verified);
  const handle = str(profile?.channel);
  if (handle) handles.add(handle);

  const linkedChannels = await collectQuery("channels", "uid", uid);
  for (const path of linkedChannels) {
    const channelId = path.slice("channels/".length);
    if (channelId) channelIds.add(channelId);
    const record = await getDocument(path);
    const recordHandle = str(record?.channel);
    if (recordHandle) handles.add(recordHandle);
  }

  const paths: string[] = [];
  paths.push(...(await collectQuery("swipes", "from", uid)));
  paths.push(...(await collectQuery("swipes", "to", uid)));

  const matchIds = await collectMatches(uid);
  for (const matchId of matchIds) {
    paths.push(...(await collectMessages(matchId)));
    paths.push(`matches/${safeDocId(matchId)}`);
  }

  paths.push(`pitchUsage/${safeDocId(uid)}`);
  paths.push(userPath(uid));

  for (const channelId of channelIds) {
    const record = await getDocument(channelPath(channelId));
    // Only unlink a channel that still belongs to this uid (or has no uid).
    if (!record || record.uid == null || record.uid === uid) {
      paths.push(channelPath(channelId));
    }
    paths.push(`entitlements/${safeDocId(channelId)}`);
    paths.push(`referralClaims/${safeDocId(channelId)}`);
    paths.push(...(await collectStripeSessions(channelId)));
  }

  for (const channelHandle of handles) {
    const code = referralCode(channelHandle);
    if (!code) continue;
    const owner = await getDocument(`referralCodes/${safeDocId(code)}`);
    const ownerChannel = str(owner?.channelId);
    if (owner && ownerChannel && channelIds.has(ownerChannel)) {
      paths.push(`referralCodes/${safeDocId(code)}`);
      paths.push(`referralRewards/${safeDocId(code)}`);
    }
  }

  const unique = [...new Set(paths)];
  await deleteDocuments(unique);
}

export async function handleAccountDeleteRequest(request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  const identity = await requestFirebaseUser(request);
  if (!identity) return json({ error: "Sign in again to delete your account." }, 401);

  let body: { confirm?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "Type DELETE to confirm." }, 400);
  }
  if (body.confirm !== "DELETE") return json({ error: "Type DELETE to confirm." }, 400);

  if (!isStorageConfigured()) {
    return json({ error: "Account deletion is not available right now.", storage: "unconfigured" }, 503);
  }

  try {
    await wipeUserAccount(identity.uid);
    return json({ ok: true });
  } catch {
    return json({ error: "Could not delete your account data right now. Try again, or email support." }, 503);
  }
}
