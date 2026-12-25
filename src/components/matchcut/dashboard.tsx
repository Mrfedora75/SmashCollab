import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Camera, Check, X } from "lucide-react";
import { NICHES, PROFILE_COUNTRIES, US_STATES, normalizeFilterNiche, type ProfileCountry, type UsState } from "@/data/creators";
import { avgViewsFigure, subscriberFigure } from "@/lib/format";
import { cn } from "@/lib/cn";
import { saveProfile, type DeskProfile } from "@/components/matchcut/onboarding";
import { DeleteAccountSection } from "@/components/matchcut/delete-account";
import { OauthNotice } from "@/components/matchcut/oauth-notice";
import { PlusBadge } from "@/components/matchcut/plus-badge";
import { ViewOnYouTubeLink } from "@/components/matchcut/view-on-youtube";
import { useDeck } from "@/lib/deck-store";
import { describeAuthError, isNeedsVerify, startYouTubeVerify } from "@/lib/firebase-user";
import { AVATAR_TARGET_CHARS, isStorableAvatar } from "@/lib/avatar";
import { isFoundingCreator } from "@/lib/founding-creator";
import { FoundingBadge } from "@/components/matchcut/founding-badge";
import { ShareCardPanel } from "@/components/matchcut/share-card-panel";
import type { ShareAudience } from "@/lib/share-cards";

const BIO_LIMIT = 150;

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "N";
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * Square-crops and re-encodes an uploaded photo as a small JPEG data URL that fits the
 * Firestore avatar limit (see src/lib/avatar.ts), stepping size and quality down as needed.
 */
function readAvatar(file: File) {
  return new Promise<string>((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(url);
      const side = Math.min(image.width, image.height);
      if (!side) {
        reject(new Error("image"));
        return;
      }
      const sx = (image.width - side) / 2;
      const sy = (image.height - side) / 2;
      for (const size of [256, 192, 160, 128, 96]) {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("canvas"));
          return;
        }
        // JPEG has no alpha: paint a background so transparent PNGs don't turn black.
        context.fillStyle = "#1c1410";
        context.fillRect(0, 0, size, size);
        context.drawImage(image, sx, sy, side, side, 0, 0, size, size);
        for (const quality of [0.82, 0.7, 0.55]) {
          const data = canvas.toDataURL("image/jpeg", quality);
          if (data.length <= AVATAR_TARGET_CHARS && isStorableAvatar(data)) {
            resolve(data);
            return;
          }
        }
      }
      reject(new Error("too-large"));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image"));
    };
    image.src = url;
  });
}

export function CreatorDashboard({
  open,
  profile,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  profile: DeskProfile;
  onOpenChange: (open: boolean) => void;
  /** Saves to the creator's account (Firestore); rejects if it did not save. */
  /** Resolves with a photo-only message when the photo was not saved (the rest was). */
  onSave: (profile: DeskProfile) => Promise<string | void>;
}) {
  const plus = useDeck((state) => state.premium);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [channel, setChannel] = useState(profile.channel);
  const [bio, setBio] = useState(profile.bio);
  const [niches, setNiches] = useState<string[]>(profile.niches);
  const [tag, setTag] = useState("");
  const [country, setCountry] = useState<ProfileCountry | "">(profile.country ?? "");
  const [stateName, setStateName] = useState<UsState | "">(profile.state ?? "");
  const [county, setCounty] = useState(profile.county ?? "");
  const [avatar, setAvatar] = useState<string | null>(profile.avatar);
  const [paused, setPaused] = useState(profile.paused === true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<{ message: string; verify: boolean } | null>(null);
  const [photoError, setPhotoError] = useState("");

  useEffect(() => {
    if (!open) return;
    setDisplayName(profile.displayName);
    setChannel(profile.channel);
    setBio(profile.bio);
    setNiches(profile.niches);
    setTag("");
    setCountry(profile.country ?? "");
    setStateName(profile.state ?? "");
    setCounty(profile.county ?? "");
    setAvatar(profile.avatar);
    setPaused(profile.paused === true);
    setMenuOpen(false);
    setSaved(false);
    setSaving(false);
    setSaveError(null);
    setPhotoError("");
  }, [open]);

  function toggle(niche: string) {
    setSaved(false);
    setNiches((current) =>
      current.some((item) => item.toLowerCase() === niche.toLowerCase())
        ? current.filter((item) => item.toLowerCase() !== niche.toLowerCase())
        : [...current, niche],
    );
  }

  function addTag(raw: string) {
    const next = normalizeFilterNiche(raw);
    setTag("");
    if (!next) return;
    setSaved(false);
    setNiches((current) =>
      current.some((item) => item.toLowerCase() === next.toLowerCase()) ? current : [...current, next],
    );
  }

  const canSave = displayName.trim().length > 0 && channel.trim().length > 0 && niches.length > 0;
  const founding = isFoundingCreator(profile.createdAt);
  const audience: ShareAudience = {
    subscribers: profile.subscribers,
    subscribersKnown: profile.subscribersKnown,
    subscribersHidden: profile.subscribersHidden,
    avgViews: profile.avgViews,
    avgViewsKnown:
      profile.avgViewsKnown ??
      (profile.subscribersKnown === false && profile.subscribersHidden !== true ? false : true),
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dashboard-panel rounded-card border border-line bg-ink p-5 shadow-card sm:p-6" aria-describedby={undefined}>
          <div className="flex items-start justify-between gap-3">
            <Dialog.Title className="font-display text-3xl leading-tight">Creator Dashboard</Dialog.Title>
            <Dialog.Close className="press flex size-11 items-center justify-center rounded-full border border-line" aria-label="Close profile">
              <X className="size-4" />
            </Dialog.Close>
          </div>

          <div className="mt-6 flex justify-center">
            <div className="relative size-24">
              <div className="flex size-24 items-center justify-center overflow-hidden rounded-full border border-line bg-ink-soft">
                {avatar ? (
                  <img src={avatar} alt="" className="size-full object-cover" />
                ) : (
                  <span className="font-display text-3xl">{initials(displayName)}</span>
                )}
              </div>
              <label className="press absolute right-0 bottom-0 flex size-11 cursor-pointer items-center justify-center rounded-full bg-accent text-on-accent">
                <Camera className="size-4" aria-hidden="true" />
                <span className="sr-only">Upload profile picture</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    if (!file.type.startsWith("image/")) {
                      setPhotoError("Choose an image file.");
                      return;
                    }
                    readAvatar(file)
                      .then((next) => {
                        setAvatar(next);
                        setPhotoError("");
                        setSaved(false);
                      })
                      .catch(() => setPhotoError("That image couldn't be used."));
                  }}
                />
              </label>
            </div>
          </div>
          <p className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-center font-medium">
            <span>{profile.channel}</span>
            {plus ? <PlusBadge size={18} /> : null}
            {founding ? <FoundingBadge size="md" /> : null}
          </p>
          {plus ? <p className="mt-1 text-center text-xs text-muted">Smash Collab Plus member</p> : null}
          {founding ? <p className="mt-1 text-center text-xs text-muted">Founding Creator — joined in Smash Collab’s first year</p> : null}
          {profile.paused ? (
            <p className="mt-2 flex justify-center">
              <span className="rounded-full border border-accent px-3 py-1 text-xs font-medium tracking-wide text-accent uppercase">Paused</span>
            </p>
          ) : null}
          {photoError ? (
            <p className="mt-2 text-center text-sm text-accent" role="alert">
              {photoError}
            </p>
          ) : null}

          <div className="mt-6 flex items-start justify-between gap-4 rounded-card border border-line bg-ink-soft p-4">
            <div className="min-w-0">
              <p id="dash-paused" className="text-sm font-medium">Pause collabs (hide me from the deck)</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {paused
                  ? "Other creators won't see you in their deck or search. Your matches and chats keep working, and you can still send collabs."
                  : "Turn on to take a break. Your matches and chats keep working."}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={paused}
              aria-labelledby="dash-paused"
              onClick={() => {
                setPaused((value) => !value);
                setSaved(false);
              }}
              className={cn("press relative h-8 w-14 shrink-0 rounded-full border border-line transition-colors", paused ? "bg-accent" : "bg-ink")}
            >
              <span className={cn("absolute top-1 left-1 size-6 rounded-full bg-cream transition-transform", paused ? "translate-x-6" : "")} />
            </button>
          </div>
          {paused !== (profile.paused === true) ? <p className="mt-2 text-xs text-muted">Tap Save Changes to apply.</p> : null}

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              Display Name
              <input
                value={displayName}
                onChange={(event) => {
                  setDisplayName(event.target.value);
                  setSaved(false);
                }}
                maxLength={40}
                className="mt-2 h-12 w-full rounded-control border border-line bg-ink px-3 text-sm text-cream"
              />
            </label>
            <label className="block text-sm">
              YouTube channel
              <input
                value={channel}
                readOnly
                maxLength={40}
                className="mt-2 h-12 w-full rounded-control border border-line bg-ink px-3 text-sm text-cream"
              />
              <span className="mt-1 block text-xs text-muted">From your verified YouTube channel. Display name is the name you can edit.</span>
            </label>
          </div>
          <ViewOnYouTubeLink
            channelId={profile.channelId}
            channelName={channel.trim() || profile.channel}
            tone="dark"
            className="mt-3"
          />

          <label className="mt-4 block text-sm" htmlFor="profile-bio">
            Short Bio
          </label>
          <textarea
            id="profile-bio"
            value={bio}
            maxLength={BIO_LIMIT}
            onChange={(event) => {
              setBio(event.target.value.slice(0, BIO_LIMIT));
              setSaved(false);
            }}
            rows={3}
            aria-describedby="bio-count"
            className="mt-2 w-full resize-none rounded-control border border-line bg-ink px-3 py-3 text-sm leading-relaxed text-cream"
          />
          <p id="bio-count" className="mt-1 text-right text-xs text-muted">
            {bio.length}/{BIO_LIMIT}
          </p>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm" htmlFor="profile-country">
              Country
              <select
                id="profile-country"
                value={country}
                onChange={(event) => {
                  const next = event.target.value as ProfileCountry | "";
                  setCountry(next);
                  if (next !== "us") setStateName("");
                  setSaved(false);
                }}
                className="mt-2 h-12 w-full rounded-control border border-line bg-ink px-3 text-sm text-cream"
              >
                <option value="">Not set</option>
                {PROFILE_COUNTRIES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            {country === "us" ? (
              <label className="block text-sm" htmlFor="profile-state">
                State
                <select
                  id="profile-state"
                  value={stateName}
                  onChange={(event) => {
                    setStateName(event.target.value as UsState | "");
                    setSaved(false);
                  }}
                  className="mt-2 h-12 w-full rounded-control border border-line bg-ink px-3 text-sm text-cream"
                >
                  <option value="">Any state</option>
                  {US_STATES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="block text-sm sm:col-span-2" htmlFor="profile-county">
              County
              <input
                id="profile-county"
                value={county}
                onChange={(event) => {
                  setCounty(event.target.value.slice(0, 40));
                  setSaved(false);
                }}
                maxLength={40}
                placeholder="Allegheny"
                className="mt-2 h-12 w-full rounded-control border border-line bg-ink px-3 text-sm text-cream"
              />
            </label>
          </div>

          <div className="relative mt-2">
            <p id="dash-niches" className="text-sm">
              Niche Tags
            </p>
            <form
              className="mt-2 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                addTag(tag);
              }}
            >
              <input
                value={tag}
                onChange={(event) => setTag(event.target.value)}
                placeholder="Add a tag, like Woodworking"
                aria-label="Add a custom niche"
                maxLength={40}
                className="h-12 min-w-0 flex-1 rounded-control border border-line bg-ink px-3 text-sm text-cream"
              />
              <button type="submit" className="press h-12 shrink-0 rounded-control border border-line px-4 text-sm">
                Add
              </button>
            </form>
            {niches.some((item) => !(NICHES as readonly string[]).includes(item)) ? (
              <ul className="mt-3 flex flex-wrap gap-2">
                {niches
                  .filter((item) => !(NICHES as readonly string[]).includes(item))
                  .map((niche) => (
                    <li key={niche}>
                      <button
                        type="button"
                        onClick={() => toggle(niche)}
                        className="press inline-flex h-9 items-center gap-1 rounded-full bg-accent px-3 text-sm text-on-accent"
                      >
                        {niche}
                        <X className="size-3" aria-hidden="true" />
                        <span className="sr-only">Remove {niche}</span>
                      </button>
                    </li>
                  ))}
              </ul>
            ) : null}
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={menuOpen}
              aria-labelledby="dash-niches"
              onClick={() => setMenuOpen((current) => !current)}
              className="press mt-2 flex h-12 w-full items-center justify-between rounded-control border border-line px-3 text-left text-sm"
            >
              <span className={niches.length === 0 ? "text-muted" : ""}>
                {niches.length === 0 ? "Select niche tags" : niches.join(", ")}
              </span>
              <span aria-hidden="true">{menuOpen ? "–" : "+"}</span>
            </button>
            {menuOpen ? (
              <ul
                role="listbox"
                aria-multiselectable="true"
                aria-labelledby="dash-niches"
                className="mt-2 max-h-48 overflow-auto rounded-control border border-line"
              >
                {NICHES.map((niche) => {
                  const on = niches.some((item) => item.toLowerCase() === niche.toLowerCase());
                  return (
                    <li key={niche}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={on}
                        onClick={() => toggle(niche)}
                        className={cn(
                          "press flex h-11 w-full items-center justify-between px-3 text-left text-sm",
                          on && "bg-ink-soft",
                        )}
                      >
                        {niche}
                        {on ? <Check className="size-4 text-accent" aria-hidden="true" /> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>

          <section className="mt-6">
            <h2 className="text-sm font-medium">Share cards</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Download a 1200×630 graphic for X, Facebook, or YouTube Community. Every card points people to smashcollab.com.
            </p>
            <div className="mt-3">
              <p className="mb-2 text-xs font-medium tracking-widest text-muted uppercase">Open for Collabs</p>
              <ShareCardPanel
                spec={{
                  kind: "open",
                  channel: profile.channel,
                  displayName: profile.displayName,
                  niches: profile.niches,
                  avatar: profile.avatar,
                  audience,
                }}
              />
            </div>
            {founding ? (
              <div className="mt-4">
                <p className="mb-2 text-xs font-medium tracking-widest text-muted uppercase">Founding Creator</p>
                <ShareCardPanel
                  spec={{
                    kind: "founding",
                    channel: profile.channel,
                    displayName: profile.displayName,
                    niches: profile.niches,
                    avatar: profile.avatar,
                  }}
                />
              </div>
            ) : null}
          </section>

          <section className="mt-6 rounded-card border border-line bg-ink-soft p-4">
            <h2 className="text-sm font-medium">Verified YouTube Stats</h2>
            <p className="mt-1 text-xs text-muted">Read-only. Taken from the YouTube connection.</p>
            <dl className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <dt className="text-xs text-muted">Subscribers</dt>
                <dd className="mt-1 font-display text-3xl leading-none">{subscriberFigure(profile)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Average views</dt>
                <dd className="mt-1 font-display text-3xl leading-none">
                  {avgViewsFigure({
                    avgViews: profile.avgViews,
                    avgViewsKnown:
                      profile.avgViewsKnown ??
                      (profile.subscribersKnown === false && profile.subscribersHidden !== true ? false : true),
                  })}
                </dd>
              </div>
            </dl>
          </section>

          <div className="mt-6">
            <OauthNotice tone="dark" />
          </div>
          <button
            type="button"
            disabled={!canSave || saving}
            onClick={async () => {
              const next: DeskProfile = {
                ...profile,
                displayName: displayName.trim(),
                channel: channel.trim(),
                bio,
                niches,
                avatar,
                country,
                state: country === "us" && stateName ? stateName : null,
                county: county.trim(),
                paused,
              };
              // Keep the edit on this device either way, but only say "saved" once the account has it.
              saveProfile(next);
              setSaved(false);
              setSaveError(null);
              setSaving(true);
              try {
                const photoProblem = await onSave(next);
                if (photoProblem) {
                  setAvatar(profile.avatar);
                  setPhotoError(`Name and bio saved, but the photo was not: ${photoProblem}`);
                }
                setSaved(true);
              } catch (error) {
                setSaveError({
                  message: `Not saved to your account: ${describeAuthError(error)}`,
                  verify: isNeedsVerify(error),
                });
              } finally {
                setSaving(false);
              }
            }}
            className="press mt-6 h-12 w-full rounded-control bg-accent text-sm font-medium text-on-accent disabled:opacity-40"
          >
            {saving ? "Saving…" : "Save Changes"}
          </button>
          {saved ? (
            <p className="mt-2 text-center text-sm text-cream" role="status">
              Changes saved.
            </p>
          ) : null}
          {saveError ? (
            <div className="mt-2 text-center text-sm text-accent" role="alert">
              <p>{saveError.message}</p>
              {saveError.verify ? (
                <button
                  type="button"
                  onClick={startYouTubeVerify}
                  className="press mt-2 h-10 rounded-control border border-line px-4 text-sm font-medium text-cream"
                >
                  Verify via YouTube
                </button>
              ) : null}
            </div>
          ) : null}
          <DeleteAccountSection />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
