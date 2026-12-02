/**
 * Server-controlled fields on public creator profiles (`users/{uid}`).
 *
 * The browser can never write these (see firestore.rules); only this module,
 * using the service account, does:
 *   subscriberCount / subscribers   from the YouTube Data API at verify time
 *   verifiedChannelId / subsVerifiedAt
 *   plus / plusUntil                mirrors the channel's Plus entitlement
 *
 * `channels/{channelId}` (server-only) holds the last YouTube-verified stats for
 * a channel and which Firebase uid it is linked to, so entitlement changes
 * (Stripe webhook, invites, comp) can be mirrored onto the right profile.
 */
import { commit, getDocument, safeDocId, type Plain } from "@/lib/server/firestore.server";
import type { FirebaseIdentity } from "@/lib/server/firebase-auth.server";
import { resolveStoredPlus, type PlusStatus, type YtAccount } from "@/lib/youtube/plus-entitlement";

export type ChannelRecord = {
  channelId: string;
  channel: string | null;
  email: string | null;
  /** Public count, including a real 0. Null when hidden, unusable, or never fetched. */
  subscriberCount: number | null;
  /** True only when subscriberCount is a public number (including 0). */
  subscribersKnown: boolean;
  /** True when the channel hides its subscriber count. */
  subscribersHidden: boolean;
  /** Null when YouTube did not return statistics. A real 0 is kept. */
  avgViews: number | null;
  uid: string | null;
};

/**
 * Read a channel document into the three public states: a real count (including 0),
 * hidden (hiddenSubscriberCount, stored as null), and unavailable (statistics never written).
 * Older documents have no subscribersHidden flag: an explicit null count is hidden, a missing
 * field means the statistics were never stored.
 */
export function channelAudience(doc: Record<string, Plain> | null | undefined): {
  subscriberCount: number | null;
  subscribersKnown: boolean;
  subscribersHidden: boolean;
  avgViews: number | null;
} {
  if (!doc) {
    return { subscriberCount: null, subscribersKnown: false, subscribersHidden: false, avgViews: null };
  }
  const rawSubs = doc.subscriberCount;
  const subscriberCount =
    typeof rawSubs === "number" && Number.isFinite(rawSubs) && rawSubs >= 0 ? Math.floor(rawSubs) : null;
  const rawViews = doc.avgViews;
  const avgViews =
    typeof rawViews === "number" && Number.isFinite(rawViews) && rawViews >= 0 ? Math.floor(rawViews) : null;
  if (doc.subscribersHidden === true) {
    return { subscriberCount: null, subscribersKnown: false, subscribersHidden: true, avgViews };
  }
  if (subscriberCount != null) {
    return { subscriberCount, subscribersKnown: true, subscribersHidden: false, avgViews };
  }
  if (doc.subscribersHidden === false || rawSubs === null) {
    // Explicit null with the flag off: statistics came back without a public count.
    // Explicit null with no flag: a hidden count stored before the flag existed.
    const hidden = doc.subscribersHidden !== false;
    return { subscriberCount: null, subscribersKnown: false, subscribersHidden: hidden, avgViews };
  }
  return { subscriberCount: null, subscribersKnown: false, subscribersHidden: false, avgViews };
}

export function channelPath(channelId: string): string {
  return `channels/${safeDocId(channelId)}`;
}

export function userPath(uid: string): string {
  return `users/${safeDocId(uid)}`;
}

function str(value: Plain | undefined): string | null {
  return typeof value === "string" && value ? value : null;
}

export async function readChannelRecord(channelId: string, get = getDocument): Promise<ChannelRecord | null> {
  const doc = await get(channelPath(channelId));
  if (!doc) return null;
  const audience = channelAudience(doc);
  return {
    channelId,
    channel: str(doc.channel),
    email: str(doc.email),
    subscriberCount: audience.subscriberCount,
    subscribersKnown: audience.subscribersKnown,
    subscribersHidden: audience.subscribersHidden,
    avgViews: audience.avgViews,
    uid: str(doc.uid),
  };
}

/**
 * Whether this Firebase user may be linked to this YouTube channel.
 * A YouTube email (from the signed session or the channel record) must match a
 * verified Firebase email. With no email on either side, a channel already
 * linked to someone else cannot be moved.
 */
export function channelBindAllowed(
  identity: FirebaseIdentity,
  account: YtAccount,
  record: { email?: string | null; uid?: string | null } | null,
): boolean {
  const trusted = identity.emailVerified && identity.email ? identity.email.trim().toLowerCase() : null;
  const youtubeEmail = (account.email || record?.email || "").trim().toLowerCase() || null;
  if (youtubeEmail) return trusted === youtubeEmail;
  if (record?.uid && record.uid !== identity.uid) return false;
  return true;
}

/**
 * Fields written for a channel YouTube just returned.
 * A hidden count is stored as null (fail closed for free collabs).
 * When statistics were not returned, the count and average are left untouched
 * so a later retry does not wipe a count we already verified.
 */
export function verifiedChannelFields(channel: {
  channelId: string;
  channel: string;
  email: string | null;
  subscribers: number;
  subscribersHidden?: boolean;
  subscribersKnown?: boolean;
  statisticsAvailable?: boolean;
  avgViews: number;
  now?: number;
}): Record<string, Plain> {
  const fields: Record<string, Plain> = {
    channelId: channel.channelId,
    channel: channel.channel,
    email: channel.email,
    verifiedAt: channel.now ?? Date.now(),
  };
  if (channel.statisticsAvailable === false) return fields;
  const hidden = channel.subscribersHidden === true;
  fields.avgViews = Math.max(0, Math.floor(channel.avgViews));
  // Written on every statistics fetch so a channel that later publishes its count
  // clears a previous hidden flag (writes are merged, not replaced).
  fields.subscribersHidden = hidden;
  fields.subscriberCount =
    hidden || channel.subscribersKnown === false
      ? null
      : Math.max(0, Math.floor(channel.subscribers));
  return fields;
}

/** Called from the YouTube OAuth callback with numbers read from the YouTube Data API. */
export async function recordVerifiedChannel(channel: {
  channelId: string;
  channel: string;
  email: string | null;
  subscribers: number;
  subscribersHidden?: boolean;
  subscribersKnown?: boolean;
  statisticsAvailable?: boolean;
  avgViews: number;
}): Promise<void> {
  await commit([
    {
      path: channelPath(channel.channelId),
      fields: verifiedChannelFields(channel),
    },
  ]);
}

function publicPlusFields(status: Pick<PlusStatus, "premium" | "premiumUntil">): Record<string, Plain> {
  const on = status.premium && typeof status.premiumUntil === "number" && status.premiumUntil > Date.now();
  return { plus: on, plusUntil: on ? Math.floor(status.premiumUntil as number) : null, plusSyncedAt: Date.now() };
}

function accountFor(record: ChannelRecord): YtAccount {
  return { channelId: record.channelId, channel: record.channel, email: record.email };
}

/**
 * Mirror a channel's current Plus status onto its linked profile. Safe to call
 * after any entitlement change; never creates a profile. Returns false when
 * there is no linked profile (or storage is unavailable).
 */
export async function syncPublicPlus(channelId: string | null | undefined, known?: PlusStatus): Promise<boolean> {
  if (!channelId) return false;
  try {
    const record = await readChannelRecord(channelId);
    if (!record?.uid) return false;
    const status = known ?? (await resolveStoredPlus(accountFor(record)));
    await commit([{ path: userPath(record.uid), fields: publicPlusFields(status), precondition: "exists" }]);
    return true;
  } catch {
    return false;
  }
}

export class ProfileBindError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ProfileBindError";
  }
}

export type BindResult = {
  channelId: string;
  subscriberCount: number | null;
  plus: PlusStatus;
};

/**
 * Link a signed-in Firebase user to the YouTube channel proven by the signed
 * session cookie, then write the server-controlled profile fields. When the
 * YouTube grant or the channel record has an email, the Firebase token must
 * carry that same verified email. See channelBindAllowed.
 */
export async function bindProfileToChannel(identity: FirebaseIdentity, account: YtAccount): Promise<BindResult> {
  const record = await readChannelRecord(account.channelId);
  const profile = await getDocument(userPath(identity.uid));
  if (!profile) throw new ProfileBindError("Create your profile first.", 409);
  if (!channelBindAllowed(identity, account, record)) {
    throw new ProfileBindError("This YouTube channel was verified with a different Google account.", 403);
  }
  const status = await resolveStoredPlus(account);
  const subscriberCount = record?.subscriberCount ?? null;
  const canonicalChannel = record?.channel || account.channel || null;
  const fields: Record<string, Plain> = {
    verifiedChannelId: account.channelId,
    channelId: account.channelId,
    ...publicPlusFields(status),
  };
  if (canonicalChannel) fields.channel = canonicalChannel;
  if (record?.avgViews != null) fields.avgViews = record.avgViews;
  if (record) {
    // null = the count is hidden or was not returned; free collabs to it are then refused (fail closed).
    fields.subscriberCount = subscriberCount;
    fields.subsVerifiedAt = Date.now();
    // Legacy display field, overwritten so an old browser-written value can't linger.
    if (subscriberCount != null) fields.subscribers = subscriberCount;
  }
  const channelFields: Record<string, Plain> = { channelId: account.channelId, uid: identity.uid, linkedAt: Date.now() };
  if (account.channel && !record?.channel) channelFields.channel = account.channel;
  if (account.email && !record?.email) channelFields.email = account.email;
  await commit([
    { path: userPath(identity.uid), fields, precondition: "exists" },
    { path: channelPath(account.channelId), fields: channelFields },
  ]);
  if (record?.uid && record.uid !== identity.uid) {
    // The channel moved to a different Firebase account: the old profile loses its verified status.
    await commit([
      {
        path: userPath(record.uid),
        fields: { verifiedChannelId: null, plus: false, plusUntil: null, plusSyncedAt: Date.now() },
        precondition: "exists",
      },
    ]).catch(() => {});
  }
  return { channelId: account.channelId, subscriberCount, plus: status };
}
