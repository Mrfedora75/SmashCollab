import { useEffect, useMemo, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import * as Dialog from "@radix-ui/react-dialog";
import { SlidersHorizontal, Settings, Search, X } from "lucide-react";
import { BRACKETS, FREE_DAILY, type Creator } from "@/data/creators";
import type { AcceptedCollab, BlockedCreator, ChatMessage, InboundCollab } from "@/data/inbox";
import { subscriberCountLabel, todayKey } from "@/lib/format";
import type { FitViewer } from "@/lib/collab-fit";
import { useDeck } from "@/lib/deck-store";
import { Mark } from "@/components/matchcut/mark";
import { FilterPanel } from "@/components/matchcut/filter-panel";
import { DiscoveryFilters } from "@/components/matchcut/discovery-filters";
import { CollabTray } from "@/components/matchcut/collab-tray";
import { DeckStage } from "@/components/matchcut/deck-stage";
import { PremiumModal } from "@/components/matchcut/premium-modal";
import { OutOfSwipes } from "@/components/matchcut/out-of-swipes";
import { AgeConfirmPrompt, AgeGate, useAgeGate } from "@/components/matchcut/age-gate";
import { CreateProfile, TermsModal, clearSession, loadProfile, loadTerms, saveProfile, SESSION_KEY, type DeskProfile } from "@/components/matchcut/onboarding";
import { loadReviews, saveReviews } from "@/components/matchcut/desk-memory";
import { InviteModal } from "@/components/matchcut/invite-modal";
import { MemberSearch } from "@/components/matchcut/member-search";
import { captureLaunchPromoFromUrl } from "@/lib/launch-promo";
import { captureReferralFromUrl, claimPendingReferral, fetchReferralStatus } from "@/lib/referrals";
import { onAuthStateChanged } from "firebase/auth";
import { saveLoginHint } from "@/lib/login-hint";
import { saveFirebaseUser, savePausedSetting, saveNotificationsSetting, describeAuthError, loadFirebaseProfile, signInToFirebase, isNeedsVerify } from "@/lib/firebase-user";
import { loadPushPref, resolveNotificationsEnabled, savePushPref } from "@/lib/push-pref";
import { fillFromSaved, reverifiedProfile } from "@/lib/profile-merge";
import { loadMemberCreators } from "@/lib/members";
import { utcDayKey } from "@/lib/collab-policy";
import { firebaseAuth, firebaseDb } from "@/lib/firebase";
import { confirmStripeSession, syncStripeAccount } from "@/lib/stripe-client";
import {
  loadMySwipes,
  sendMessage,
  syncProfileOnServer,
  setMatchBlocked,
  watchInboundFeed,
  watchMatches,
  watchMessages,
  type InboundRemote,
  type RemoteMatch,
  type RemoteMessage,
} from "@/lib/collab";
import { SiteFooter } from "@/components/site-footer";
import { ChannelRetryNotice } from "@/components/matchcut/channel-retry-notice";
import { NoYouTubeChannelNotice } from "@/components/matchcut/no-channel-notice";
import { canRetryChannelFetch, clearYtQueryParams, ytErrorMessage } from "@/components/matchcut/onboarding-helpers";
import type { VerifiedChannel } from "@/components/matchcut/onboarding-storage";
import { Inbox, ChatThread } from "@/components/matchcut/inbox";
import { ReviewModal, type SavedReview } from "@/components/matchcut/review-modal";
import { PreferencesModal } from "@/components/matchcut/preferences";
import { CreatorDashboard } from "@/components/matchcut/dashboard";
import { PlusBadge } from "@/components/matchcut/plus-badge";
import { FoundingBadge } from "@/components/matchcut/founding-badge";
import { isFoundingCreator } from "@/lib/founding-creator";
import { Landing } from "@/components/marketing/landing";
import { isNoChannelSearch, showLanding, wantsAppFromSearch } from "@/lib/landing";

/**
 * Start loading Firebase Auth as soon as a visitor taps Sign in, while they answer the
 * age check and terms, so the Google window opens straight from the later tap and is
 * not popup-blocked. Only warms the same cached instance; no sign-in happens here.
 */
function warmUpSignIn(): void {
  void firebaseAuth().catch(() => null);
}

export function MatchcutApp() {
  const hydrate = useDeck((state) => state.hydrate);
  const premium = useDeck((state) => state.premium);
  const notes = useDeck((state) => state.notes);
  const swipes = useDeck((state) => state.swipes);
  const niches = useDeck((state) => state.niches);
  const minBracket = useDeck((state) => state.minBracket);
  const maxBracket = useDeck((state) => state.maxBracket);
  const location = useDeck((state) => state.location);
  const sort = useDeck((state) => state.sort);
  const announcement = useDeck((state) => state.announcement);
  const authError = useDeck((state) => state.authError);
  const openPremium = useDeck((state) => state.openPremium);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [collabsOpen, setCollabsOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [reviewFor, setReviewFor] = useState<string | null>(null);
  const [reviews, setReviews] = useState<Record<string, SavedReview>>({});
  const [inbound, setInbound] = useState<InboundRemote[]>([]);
  const [inboundPlus, setInboundPlus] = useState(false);
  const [inboundCount, setInboundCount] = useState(0);
  const [matches, setMatches] = useState<RemoteMatch[]>([]);
  const [myUid, setMyUid] = useState<string | null>(null);
  const [chatId, setChatId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<RemoteMessage[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const members = useDeck((state) => state.members);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [askingPush, setAskingPush] = useState(false);
  const [pauseSaving, setPauseSaving] = useState(false);
  const [pauseError, setPauseError] = useState<string | null>(null);
  const [notifySaving, setNotifySaving] = useState(false);
  const [notifyError, setNotifyError] = useState<string | null>(null);
  const [memoryReady, setMemoryReady] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [channelRetryReason, setChannelRetryReason] = useState<string | null>(null);
  const [signInNotice, setSignInNotice] = useState<string | null>(null);
  const { age, choose } = useAgeGate();
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  const noChannel = isNoChannelSearch(searchStr);
  const [terms, setTerms] = useState(false);
  const [profile, setProfile] = useState<DeskProfile | null>(null);
  const [pendingChannel, setPendingChannel] = useState<VerifiedChannel | null>(null);
  const [signedIn, setSignedIn] = useState(true);
  // Signed-out visitors see the public landing page until they tap Get started / Sign in.
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    // Read before the effects below clear ?yt / ?checkout from the URL.
    if (wantsAppFromSearch(window.location.search)) {
      warmUpSignIn();
      setEntered(true);
      const params = new URLSearchParams(window.location.search);
      if (params.has("start")) {
        params.delete("start");
        const next = `${window.location.pathname}${params.toString() ? `?${params}` : ""}${window.location.hash}`;
        window.history.replaceState(null, "", next);
      }
    }
    hydrate();
    const storedProfile = loadProfile();
    const sessionOn = localStorage.getItem(SESSION_KEY) !== "0" && storedProfile != null;
    setTerms(loadTerms());
    setProfile(sessionOn ? storedProfile : null);
    setSignedIn(sessionOn);
    setReviews(loadReviews());
    setPushEnabled(loadPushPref());
    setMemoryReady(true);
    const params = new URLSearchParams(window.location.search);
    if (params.get("deleted") === "1") {
      setToast("Your Smash Collab account has been deleted. You can close this page or create a new profile later.");
      params.delete("deleted");
      const next = `${window.location.pathname}${params.toString() ? `?${params}` : ""}${window.location.hash}`;
      window.history.replaceState(null, "", next);
    }
  }, [hydrate]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const yt = params.get("yt");
    if (yt !== "ok" && yt !== "error") return;
    if (yt === "error" && params.get("reason") === "no_channel") {
      // The full-page notice reads this query. Leave it in place, and don't enter the app.
      setChannelRetryReason(null);
      setSignInNotice(null);
      return;
    }
    if (yt === "error") {
      const reason = params.get("reason");
      if (canRetryChannelFetch(reason)) {
        setChannelRetryReason(reason);
        setSignInNotice(null);
      } else {
        setChannelRetryReason(null);
        const message = ytErrorMessage(reason);
        setSignInNotice(message);
        setToast(message);
      }
      clearYtQueryParams();
      return;
    }
    setChannelRetryReason(null);
    setSignInNotice(null);
    clearYtQueryParams();
    void (async () => {
      try {
        const res = await fetch("/api/youtube/me", {
          method: "GET",
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        });
        if (!res.ok) {
          setToast(ytErrorMessage("unknown"));
          return;
        }
        const data = (await res.json()) as VerifiedChannel;
        const verified: VerifiedChannel = {
          displayName: data.displayName,
          channel: data.channel,
          channelId: data.channelId,
          subscribers: data.subscribers,
          subscribersKnown: data.subscribersKnown !== false,
          subscribersHidden: data.subscribersHidden === true,
          avgViews: data.avgViews,
          avatar: data.avatar,
          premium: data.premium === true,
          premiumUntil: typeof data.premiumUntil === "number" ? data.premiumUntil : null,
        };
        if (
          verified.premium === true &&
          typeof verified.premiumUntil === "number" &&
          verified.premiumUntil > Date.now()
        ) {
          useDeck.getState().setPremium(true, verified.premiumUntil, "Plus restored for this YouTube channel.");
        }
        // Sign in to Firebase right away: the Google ID token cookie from this verification is
        // one-shot and only lives ~10 minutes, so don't wait for the niche picker.
        let signInError: unknown = null;
        try {
          await signInToFirebase();
        } catch (error) {
          signInError = error;
        }
        const local = loadProfile();
        let existing = local && local.niches.length > 0 ? local : null;
        if (!signInError) {
          // Firestore is the source of truth for the profile; this device only fills gaps.
          const saved = await loadFirebaseProfile().catch(() => null);
          if (saved && (!saved.channelId || saved.channelId === verified.channelId)) {
            existing = existing ? fillFromSaved(saved, existing as unknown as Record<string, unknown>) : saved;
          }
        }
        if (existing && existing.niches.length > 0) {
          const next: DeskProfile = reverifiedProfile(existing, verified);
          saveProfile(next);
          setProfile(next);
          setSignedIn(true);
          if (signInError) {
            useDeck.getState().setAuthError(describeAuthError(signInError));
          } else {
            void saveFirebaseUser(next, { mode: "onboarding" })
              .then((saved) => saveProfile(saved))
              .catch((error) => setToast(`Your profile was not saved to your account: ${describeAuthError(error)}`));
          }
          void syncStripeAccount();
          setPendingChannel(null);
          setToast(`Connected ${next.channel}`);
          return;
        }
        setPendingChannel(verified);
        setProfile(null);
        setSignedIn(false);
      } catch {
        setToast(ytErrorMessage("unknown"));
      }
    })();
  }, []);

  useEffect(() => {
    if (!memoryReady) return;
    saveReviews(reviews);
  }, [memoryReady, reviews]);

  useEffect(() => {
    // The pre-hydration script (see __root.tsx) hides the landing page while we find out
    // whether this browser is signed in. Now we know, so let it show if it should.
    if (memoryReady) document.documentElement.removeAttribute("data-session");
  }, [memoryReady]);

  const viewer = useMemo<FitViewer | null>(() => {
    if (!profile) return null;
    return {
      niches: profile.niches,
      subscribers: profile.subscribers,
      avgViews: profile.avgViews,
      country: profile.country,
      state: profile.state,
      county: profile.county,
    };
  }, [profile]);

  useEffect(() => {
    useDeck.getState().setMe(profile && viewer ? { channel: profile.channel, ...viewer } : null);
  }, [profile, viewer]);

  useEffect(() => {
    useDeck.getState().setOnMatch((creatorId) => {
      const creator = useDeck.getState().members.find((item) => item.id === creatorId);
      setToast(`It's a match${creator ? ` with ${creator.channel}` : ""}! Say hi in Matches & Messages.`);
    });
    return () => useDeck.getState().setOnMatch(null);
  }, []);

  function logOut() {
    useDeck.getState().setMembers([], "auth");
    useDeck.getState().setAuthError(null);
    clearSession();
    setSignedIn(false);
    setProfile(null);
    setEntered(false);
    setDashboardOpen(false);
    setInboxOpen(false);
    setFiltersOpen(false);
    setCollabsOpen(false);
    setPrefsOpen(false);
    setInviteOpen(false);
    setChatId(null);
    setReviewFor(null);
  }

  /** Settings > Pause collabs: saves just the paused flag to the account right away. */
  async function togglePaused() {
    if (!profile || pauseSaving) return;
    const before = profile;
    const next: DeskProfile = { ...profile, paused: profile.paused !== true };
    setPauseError(null);
    setPauseSaving(true);
    setProfile(next);
    saveProfile(next);
    try {
      await savePausedSetting(next.paused === true);
    } catch (error) {
      setProfile(before);
      saveProfile(before);
      setPauseError(`Not saved to your account: ${describeAuthError(error)}`);
    } finally {
      setPauseSaving(false);
    }
  }

  // The account's saved choice wins once the profile is loaded; this device's choice until then.
  const accountNotifications = profile?.notificationsEnabled;
  useEffect(() => {
    if (!memoryReady) return;
    setPushEnabled(resolveNotificationsEnabled(accountNotifications, loadPushPref()));
  }, [accountNotifications, memoryReady]);

  /** Settings > Enable Push Notifications: kept on this device and saved to the account right away. */
  async function setNotifications(enabled: boolean) {
    if (notifySaving) return;
    const deviceBefore = loadPushPref();
    setNotifyError(null);
    savePushPref(enabled);
    setPushEnabled(enabled);
    if (!signedIn || !profile) return;
    const before = profile;
    const next: DeskProfile = { ...profile, notificationsEnabled: enabled };
    setNotifySaving(true);
    setProfile(next);
    saveProfile(next);
    try {
      await saveNotificationsSetting(enabled);
    } catch (error) {
      savePushPref(deviceBefore);
      setProfile(before);
      saveProfile(before);
      setPushEnabled(resolveNotificationsEnabled(before.notificationsEnabled, deviceBefore));
      setNotifyError(`Not saved to your account: ${describeAuthError(error)}`);
    } finally {
      setNotifySaving(false);
    }
  }

  function finishSignIn(next: DeskProfile, warning?: string) {
    setProfile(next);
    setSignedIn(true);
    useDeck.getState().setAuthError(null);
    if (warning) setToast(warning);
    void claimPendingReferral(next.channel).then((until) => {
      if (!until) return;
      // Re-read Plus from the server, which recorded the invite reward.
      void syncStripeAccount();
      setToast("14 days of Plus from your invite.");
    });
  }

  useEffect(() => {
    if (!signedIn || !profile) return;
    let stop = () => {};
    let cancelled = false;
    void firebaseAuth().then((auth) => {
      if (cancelled) return;
      if (!auth) {
        useDeck.getState().setAuthError("Firebase is not configured.");
        useDeck.getState().setMembers([], "auth");
        return;
      }
      const current = profile;
      let request = 0;
      let unwatch: Array<() => void> = [];
      let restoreTried = false;
      const stopAuth = onAuthStateChanged(auth, (user) => {
        const ticket = ++request;
        for (const fn of unwatch) fn();
        unwatch = [];
        setMyUid(user?.uid ?? null);
        if (!user) {
          setInbound([]);
          setInboundPlus(false);
          setInboundCount(0);
          setMatches([]);
          if (restoreTried) {
            useDeck.getState().setMembers([], "auth");
            return;
          }
          // No Firebase session in this browser: restore it silently from the verified-channel
          // cookie (custom token). Success fires this listener again with the user.
          restoreTried = true;
          useDeck.getState().setMembers([], "loading");
          void signInToFirebase().catch((error) => {
            if (cancelled || ticket !== request) return;
            if (!isNeedsVerify(error)) useDeck.getState().setAuthError(describeAuthError(error));
            useDeck.getState().setMembers([], "auth");
          });
          return;
        }
        // Keep the "Continue as" hint in step with the account actually signed in (Continue,
        // a different Google account, or a full YouTube verification).
        saveLoginHint({ channel: current.channel, displayName: current.displayName, avatar: current.avatar, email: user.email });
        void firebaseDb().then((db) => {
          if (!db || ticket !== request) return;
          const onError = (error: unknown) => useDeck.getState().setAuthError(describeAuthError(error));
          unwatch.push(
            watchInboundFeed((snap) => {
              if (ticket !== request) return;
              setInboundPlus(snap.plus);
              setInboundCount(snap.count);
              setInbound(snap.plus ? snap.items : []);
            }, onError),
          );
          unwatch.push(watchMatches(db, user.uid, setMatches, onError));
        });
        // Server writes the verified subscriber count + Plus flag onto this profile and reports today's free collabs.
        void syncProfileOnServer().then((sync) => {
          if (sync && ticket === request) useDeck.getState().setServerFree(sync.day, sync.freeUsedToday);
        });
        void loadMySwipes()
          .then((remote) => {
            if (ticket === request) useDeck.getState().setRemoteSwipes(remote);
          })
          .catch((error) => useDeck.getState().setAuthError(describeAuthError(error)));
        useDeck.getState().setMembers([], "loading");
        void loadMemberCreators({ channelId: current.channelId, channel: current.channel })
          .then((result) => {
            if (ticket !== request) return;
            if (result.status === "ready") useDeck.getState().setAuthError(null);
            useDeck.getState().setMembers(result.members, result.status);
          })
          .catch((error) => {
            if (ticket !== request) return;
            useDeck.getState().setAuthError(describeAuthError(error));
            useDeck.getState().setMembers([], "error");
          });
      });
      stop = () => {
        stopAuth();
        for (const fn of unwatch) fn();
        unwatch = [];
      };
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [signedIn, profile]);

  useEffect(() => {
    captureLaunchPromoFromUrl();
    captureReferralFromUrl();
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get("session_id");
    const checkout = params.get("checkout");
    if (checkout) {
      params.delete("checkout");
      params.delete("session_id");
      const next = `${window.location.pathname}${params.toString() ? `?${params}` : ""}${window.location.hash}`;
      window.history.replaceState(null, "", next);
    }
    void (async () => {
      if (checkout === "success" && sessionId) {
        setToast(await confirmStripeSession(sessionId));
        return;
      }
      if (checkout === "cancel") setToast("Checkout canceled. No charge was made.");
      await syncStripeAccount();
    })();
  }, []);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    // Registers this creator's invite code on the server and refreshes Plus (invite rewards live there).
    void fetchReferralStatus().then((status) => {
      if (cancelled || !status || status.plusUntil <= Date.now()) return;
      void syncStripeAccount();
    });
    return () => {
      cancelled = true;
    };
  }, [profile]);

  useEffect(() => {
    if (!signedIn || !profile || profile.createdAt !== undefined) return;
    let cancelled = false;
    void loadFirebaseProfile()
      .then((saved) => {
        if (cancelled || !saved) return;
        setProfile((current) => {
          if (!current || current.createdAt !== undefined) return current;
          const next = { ...current, createdAt: saved.createdAt ?? null };
          saveProfile(next);
          return next;
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [signedIn, profile]);

  useEffect(() => {
    if (!toast) return;
    // Longer messages (e.g. a failed save) stay up long enough to read.
    const timer = window.setTimeout(() => setToast(null), toast.length > 60 ? 7000 : 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const lookup = (creatorId: string): Creator | undefined => members.find((item) => item.id === creatorId);
  const swipedIds = new Set(swipes.map((swipe) => swipe.creatorId));
  const hiddenMatches = new Set(matches.filter((match) => match.blockedBy).map((match) => match.other));
  const revealedInbound = inboundPlus ? inbound : [];
  const pending: InboundCollab[] = revealedInbound
    .filter((item) => !swipedIds.has(item.from) && !hiddenMatches.has(item.from))
    .map((item) => ({ creatorId: item.from, ago: timeAgo(item.at), message: item.note || "Wants to collab.", title: "Collab request" }));
  const inboxCount = inboundPlus ? pending.length : inboundCount;
  const collabFor = (match: RemoteMatch): AcceptedCollab => {
    const creator = lookup(match.other);
    const theirNote = revealedInbound.find((item) => item.from === match.other)?.note;
    return {
      id: match.id,
      creatorId: match.other,
      title: `Collab with ${creator?.channel ?? "a creator"}`,
      when: `Matched ${new Date(match.createdAt).toLocaleDateString()}`,
      summary: theirNote || notes[match.other] || "You both sent a collab.",
      blockedBy: match.blockedBy,
    };
  };
  const accepted: AcceptedCollab[] = matches.filter((match) => !match.blockedBy).map(collabFor);
  const blocked: BlockedCreator[] = matches
    .filter((match) => match.blockedBy && match.blockedBy === myUid)
    .map((match) => ({ creatorId: match.other, channel: lookup(match.other)?.channel ?? "Creator", collab: collabFor(match), messages: [] }));
  const threadMessages: ChatMessage[] = chatMessages.map((message) => ({
    id: message.id,
    from: message.from === myUid ? "you" : "them",
    text: message.text,
  }));

  useEffect(() => {
    useDeck.getState().setMatched(matches.map((match) => match.other));
  }, [matches]);

  useEffect(() => {
    setChatMessages([]);
    setChatError(null);
    if (!chatId) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void watchMessages(chatId, setChatMessages, (error) => setChatError(describeAuthError(error)))
      .then((unsubscribe) => {
        if (cancelled) unsubscribe();
        else stop = unsubscribe;
      })
      .catch((error) => setChatError(describeAuthError(error)));
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [chatId]);

  function blockOpenThread() {
    if (!chatId) return;
    const id = chatId;
    setChatId(null);
    void setMatchBlocked(id, true)
      .then(() => setToast("User blocked"))
      .catch((error) => setToast(describeAuthError(error)));
  }

  function unblockCreator(creatorId: string) {
    const match = matches.find((item) => item.other === creatorId && item.blockedBy === myUid);
    if (!match) return;
    void setMatchBlocked(match.id, false)
      .then(() => setToast("User unblocked"))
      .catch((error) => setToast(describeAuthError(error)));
  }

  const extraCollabs = useDeck((state) => state.extraCollabs);
  const serverFree = useDeck((state) => state.serverFree);
  const collabsToday = Math.max(
    swipes.filter((swipe) => swipe.direction === "pitch" && swipe.day === todayKey()).length,
    serverFree && serverFree.day === utcDayKey() ? serverFree.count : 0,
  );
  const dailyCap = FREE_DAILY;
  const remaining = Math.max(0, dailyCap - collabsToday) + (premium ? 0 : extraCollabs);
  const collabLabel = remaining === 1 ? "1 collab left" : `${remaining} collabs left`;
  const allowance = dailyCap + (premium ? 0 : extraCollabs);
  const meter = premium ? 100 : (remaining / Math.max(allowance, 1)) * 100;
  const collabCount = swipes.filter((swipe) => swipe.direction === "pitch").length;
  const outbound = swipes
    .filter((swipe) => swipe.direction === "pitch")
    .slice()
    .reverse()
    .map((swipe) => ({
      creatorId: swipe.creatorId,
      message: notes[swipe.creatorId] ?? "",
      status: accepted.some((collab) => collab.creatorId === swipe.creatorId) ? ("accepted" as const) : ("pending" as const),
    }));
  const filtersOn =
    niches.length > 0 ||
    location !== "global" ||
    minBracket !== 0 ||
    maxBracket !== BRACKETS.length - 1 ||
    sort !== "fit";
  const deskReady = age === "adult" && terms && signedIn && profile != null;
  const deskProfile: DeskProfile = profile ?? {
    channel: "",
    subscribers: 0,
    avgViews: 0,
    niches: [],
    displayName: "",
    bio: "",
    avatar: null,
  };
  const signedInWithProfile = signedIn && profile != null;
  const toastView = (
    <div className="toast" aria-live="polite">
      {toast ? <p className="rounded-control bg-cream px-4 py-3 text-sm font-medium text-ink-text shadow-card">{toast}</p> : null}
    </div>
  );

  const noChannelNotice = noChannel ? <NoYouTubeChannelNotice /> : null;

  if (showLanding({ signedIn, hasProfile: profile != null, entered, noChannel })) {
    return (
      <>
        <Landing
          onStart={() => {
            warmUpSignIn();
            setEntered(true);
          }}
        />
        {toastView}
        {noChannelNotice}
      </>
    );
  }

  return (
    <>
    <div className={deskReady ? "flex min-h-dvh flex-col" : "app-locked flex min-h-dvh flex-col"} inert={!deskReady}>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <header className="border-b border-line">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3">
          <div className="flex shrink-0 items-center gap-2.5">
            <Mark className="size-10 shrink-0 text-cream" />
            <p className="font-display text-[1.75rem] leading-none">Smash Collab</p>
          </div>
          {signedIn && profile ? (
            <div className="flex min-w-0 basis-full items-center gap-3 sm:basis-auto sm:flex-1">
              {profile.avatar ? (
                <img
                  src={profile.avatar}
                  alt=""
                  className="size-14 shrink-0 rounded-full object-cover ring-2 ring-accent ring-offset-2 ring-offset-ink sm:size-12"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex size-14 shrink-0 items-center justify-center rounded-full bg-ink-soft font-display text-2xl text-cream ring-2 ring-accent ring-offset-2 ring-offset-ink sm:size-12"
                >
                  {deskProfile.channel.replace(/^@/, "").charAt(0).toUpperCase()}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="flex min-w-0 items-center gap-1.5 text-[15px] leading-snug font-semibold text-cream sm:text-base">
                  <span className="truncate" title={deskProfile.channel}>
                    {deskProfile.channel}
                  </span>
                  {premium ? <PlusBadge size={20} /> : null}
                  {isFoundingCreator(profile.createdAt) ? <FoundingBadge /> : null}
                </p>
                <p className="mt-0.5 truncate text-sm text-cream/75">
                  {subscriberCountLabel(deskProfile)}
                  {deskProfile.niches.length > 0 ? ` · ${deskProfile.niches.join(" & ")}` : ""}
                </p>
              </div>
            </div>
          ) : null}
          <div className="flex w-full flex-wrap items-center gap-1.5 min-[400px]:gap-2 sm:ml-auto sm:w-auto sm:justify-end sm:gap-3">
            {signedInWithProfile ? (
              <div className="hidden text-right sm:block">
                <p className="whitespace-nowrap text-sm">{premium ? "Unlimited collabs" : collabLabel}</p>
                {!premium ? (
                  <div className="mt-1 ml-auto h-1 w-24 overflow-hidden rounded-full bg-line" aria-hidden="true">
                    <div className="h-full bg-accent" style={{ width: `${meter}%` }} />
                  </div>
                ) : null}
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => setInboxOpen(true)}
              className="press hidden h-11 items-center whitespace-nowrap rounded-control border border-line px-3 text-sm sm:inline-flex"
            >
              Matches & Messages
            </button>
            <button
              type="button"
              onClick={() => setFiltersOpen(true)}
              className="press hidden h-11 items-center gap-2 rounded-control border border-line px-3 text-sm xl:inline-flex"
            >
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              Filters
            </button>
            {signedIn && profile ? (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="press hidden h-11 items-center gap-2 whitespace-nowrap rounded-control border border-line px-3 text-sm sm:inline-flex"
              >
                <Search className="size-4" aria-hidden="true" />
                Member Search
              </button>
            ) : null}
            {signedIn && profile ? (
              <button
                type="button"
                onClick={() => setInviteOpen(true)}
                className="press h-11 flex-1 whitespace-nowrap rounded-control border border-line px-2.5 text-[13px] min-[400px]:px-3 min-[400px]:text-sm sm:flex-none"
              >
                <span className="sm:hidden">Invite</span>
                <span className="hidden sm:inline">Invite Creators</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => openPremium(null)}
              className="press h-11 flex-1 whitespace-nowrap rounded-control bg-accent px-3 text-[13px] min-[400px]:px-4 min-[400px]:text-sm font-medium text-on-accent sm:flex-none"
            >
              {premium ? "Plus" : "Upgrade"}
            </button>
            {signedIn ? (
              <button
                type="button"
                onClick={() => setDashboardOpen(true)}
                className="press h-11 flex-1 whitespace-nowrap rounded-control border border-line px-2.5 text-[13px] min-[400px]:px-3 min-[400px]:text-sm sm:flex-none"
              >
                My Profile
              </button>
            ) : null}
            {signedIn ? (
              <button
                type="button"
                onClick={logOut}
                className="press h-11 flex-1 whitespace-nowrap rounded-control border border-line px-2.5 text-[13px] min-[400px]:px-3 min-[400px]:text-sm sm:flex-none"
              >
                Log Out
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setPrefsOpen(true)}
              className="press flex size-11 shrink-0 items-center justify-center rounded-full border border-line"
              aria-label="Settings"
            >
              <Settings className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="flex flex-col gap-2 px-4 pb-3 xl:hidden">
          <button
            type="button"
            onClick={() => setInboxOpen(true)}
            className="press flex h-11 items-center justify-center rounded-control border border-line text-sm sm:hidden"
          >
            Matches & Messages
            {inboxCount > 0 ? ` · ${inboxCount}` : ""}
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="press flex h-11 flex-1 items-center justify-center gap-2 rounded-control border border-line text-sm sm:hidden"
            >
              <Search className="size-4" aria-hidden="true" />
              Search
            </button>
            <button
              type="button"
              onClick={() => setFiltersOpen(true)}
              className="press flex h-11 flex-1 items-center justify-center gap-2 rounded-control border border-line text-sm"
            >
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              Filters{filtersOn ? " · on" : ""}
            </button>
            <button
              type="button"
              onClick={() => setCollabsOpen(true)}
              className="press flex h-11 flex-1 items-center justify-center gap-2 rounded-control border border-line text-sm"
            >
              Collabs{collabCount > 0 ? ` · ${collabCount}` : ""}
            </button>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-80 shrink-0 overflow-y-auto border-r border-line lg:block">
          <FilterPanel />
        </aside>
        <main className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
          {signedInWithProfile ? (
            <div className="px-4 pt-4 sm:hidden">
              <p className="text-sm text-muted">{premium ? "Unlimited collabs" : `${collabLabel} today`}</p>
              {!premium ? (
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
                  <div className="h-full bg-accent" style={{ width: `${meter}%` }} />
                </div>
              ) : null}
            </div>
          ) : null}
          {authError ? (
            <p className="mx-4 mt-4 rounded-control border border-line bg-ink-soft px-4 py-3 text-sm text-cream" role="alert">
              {authError}
            </p>
          ) : null}
          {profile && channelRetryReason ? (
            <div className="px-4 pt-4">
              <ChannelRetryNotice reason={channelRetryReason} tone="dark" />
            </div>
          ) : null}
          <DeckStage
            channel={deskProfile.channel}
            subscribers={deskProfile.subscribers}
            subscribersKnown={deskProfile.subscribersKnown}
            subscribersHidden={deskProfile.subscribersHidden}
            viewer={viewer}
          />
        </main>
        <aside className="hidden w-80 shrink-0 overflow-y-auto border-l border-line xl:block">
          <CollabTray idPrefix="desk" />
        </aside>
      </div>

      <DiscoveryFilters open={filtersOpen} onOpenChange={setFiltersOpen} />

      <Dialog.Root open={collabsOpen} onOpenChange={setCollabsOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="overlay xl:hidden" />
          <Dialog.Content className="drawer drawer-right border-l border-line bg-ink xl:hidden" aria-describedby={undefined}>
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <Dialog.Title className="font-display text-2xl">Collabs</Dialog.Title>
              <Dialog.Close className="press flex size-11 items-center justify-center rounded-full border border-line" aria-label="Close collabs">
                <X className="size-4" />
              </Dialog.Close>
            </div>
            <p className="px-5 pt-4 text-sm text-muted">They see your collab in their inbox. If they send one back, you match.</p>
            <CollabTray idPrefix="sheet" heading={false} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <PremiumModal />
      <OutOfSwipes />
    </div>
    <SiteFooter />
    <Dialog.Root open={inboxOpen} onOpenChange={setInboxOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="drawer drawer-right border-l border-line bg-ink" aria-describedby={undefined}>
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <Dialog.Title className="font-display text-2xl">Matches & Messages</Dialog.Title>
            <Dialog.Close className="press flex size-11 items-center justify-center rounded-full border border-line" aria-label="Close matches">
              <X className="size-4" />
            </Dialog.Close>
          </div>
          <Inbox
            pending={pending}
            accepted={accepted}
            outbound={outbound}
            revealInbound={inboundPlus}
            lockedCount={inboundCount}
            reviews={reviews}
            heading={false}
            onUpgrade={() => {
              setInboxOpen(false);
              openPremium(null);
            }}
            lookup={lookup}
            me={profile ? { channel: profile.channel, niches: profile.niches, avatar: profile.avatar } : undefined}
            onAccept={(collab) => {
              // Accepting = sending a collab back, which creates the match.
              useDeck.getState().commit(collab.creatorId, "pitch");
            }}
            onDecline={(creatorId) => useDeck.getState().commit(creatorId, "pass")}
            onOpen={setChatId}
            onReview={(collabId) => {
              setInboxOpen(false);
              setReviewFor(collabId);
            }}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
    <ChatThread
      collab={accepted.find((item) => item.id === chatId) ?? null}
      creator={lookup(accepted.find((item) => item.id === chatId)?.creatorId ?? "")}
      messages={threadMessages}
      error={chatError}
      onClose={() => setChatId(null)}
      onSend={(text) => {
        if (!chatId) return;
        void sendMessage(chatId, text).catch((error) => setChatError(describeAuthError(error)));
      }}
      onBlock={blockOpenThread}
      me={profile ? { channel: profile.channel, niches: profile.niches, avatar: profile.avatar } : undefined}
    />
    <ReviewModal
      collabId={reviewFor}
      collab={accepted.find((item) => item.id === reviewFor)}
      creator={lookup(accepted.find((item) => item.id === reviewFor)?.creatorId ?? "")}
      saved={reviewFor ? reviews[reviewFor] : undefined}
      onClose={() => setReviewFor(null)}
      onReturn={() => {
        setReviewFor(null);
        setInboxOpen(true);
      }}
      onSave={(collabId, review) => setReviews((current) => ({ ...current, [collabId]: review }))}
    />
    <PreferencesModal
      open={prefsOpen}
      pushEnabled={pushEnabled}
      asking={askingPush}
      onOpenChange={setPrefsOpen}
      notifySaving={notifySaving}
      notifyError={notifyError}
      onToggle={() => {
        if (notifySaving) return;
        if (pushEnabled) {
          void setNotifications(false);
          return;
        }
        setAskingPush(true);
      }}
      onAllow={() => {
        setAskingPush(false);
        void setNotifications(true);
      }}
      onBlock={() => {
        setAskingPush(false);
        if (pushEnabled) void setNotifications(false);
      }}
      paused={profile?.paused === true}
      pauseAvailable={signedIn && profile != null}
      pauseSaving={pauseSaving}
      pauseError={pauseError}
      onTogglePause={togglePaused}
      blocked={blocked}
      onUnblock={unblockCreator}
      deleteAvailable={signedIn && profile != null}
    />
    {profile ? (
      <CreatorDashboard
        open={dashboardOpen}
        profile={profile}
        onOpenChange={setDashboardOpen}
        onSave={async (next) => {
          setProfile(next);
          // Throws (and the dashboard shows why) if the account did not get the change.
          // A photo that could not be saved does not fail the save: the text fields are kept
          // and the dashboard shows a photo-only message.
          let photoError: string | undefined;
          const saved = await saveFirebaseUser(next, {
            mode: "edit",
            onPhotoNotSaved: (message) => {
              photoError = message;
            },
          });
          if (photoError) {
            saveProfile(saved);
            setProfile(saved);
          }
          return photoError;
        }}
      />
    ) : null}
    {profile ? (
      <InviteModal open={inviteOpen} channel={profile.channel} onOpenChange={setInviteOpen} />
    ) : null}
    <MemberSearch open={searchOpen} onOpenChange={setSearchOpen} />
    <AgeGate age={age} onChoose={choose} />
    <AgeConfirmPrompt
      open={deskReady && profile != null && profile.ageConfirmed !== true}
      onConfirm={async () => {
        if (!profile) return;
        const saved = await saveFirebaseUser({ ...profile, ageConfirmed: true }, { mode: "onboarding" });
        saveProfile(saved);
        setProfile(saved);
      }}
    />
    <TermsModal open={age === "adult" && !terms} onAccept={() => setTerms(true)} />
    {age === "adult" && terms && !profile ? (
      <CreateProfile
        verifiedChannel={pendingChannel}
        channelRetryReason={channelRetryReason}
        signInNotice={signInNotice}
        onComplete={finishSignIn}
        onDismiss={() => setEntered(false)}
      />
    ) : null}
    {toastView}
    {noChannelNotice}
    </>
  );
}

function timeAgo(at: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - at) / 60_000));
  if (minutes < 60) return minutes <= 1 ? "Just now" : `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  return days === 1 ? "Yesterday" : `${days}d`;
}
