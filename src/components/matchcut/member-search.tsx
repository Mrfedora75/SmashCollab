import { useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Search, X } from "lucide-react";
import { bracketOf, isPlusChannel, type Creator } from "@/data/creators";
import { creatorSubscriberSearch } from "@/lib/format";
import { useDeck } from "@/lib/deck-store";
import { PlusBadge } from "@/components/matchcut/plus-badge";
import { FoundingBadge } from "@/components/matchcut/founding-badge";
import { CardFace } from "@/components/matchcut/card-face";
import { ViewOnYouTubeLink } from "@/components/matchcut/view-on-youtube";

export function MemberSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const members = useDeck((state) => state.members);
  const membersStatus = useDeck((state) => state.membersStatus);
  const authError = useDeck((state) => state.authError);
  const premium = useDeck((state) => state.premium);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Creator | null>(null);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return members;
    return members.filter((creator) => {
      const channel = creator.channel.toLowerCase();
      const name = creator.name.toLowerCase();
      const place = `${creator.state ?? ""} ${creator.county ?? ""}`.toLowerCase();
      const niche = creator.niches.some((item) => item.toLowerCase().includes(needle));
      return channel.includes(needle) || name.includes(needle) || niche || place.includes(needle);
    });
  }, [members, query]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dashboard-panel rounded-card border border-line bg-ink p-5 text-cream shadow-card sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="font-display text-3xl leading-tight">Member Search</Dialog.Title>
              <Dialog.Description className="mt-2 text-sm text-muted">
                Find creators by channel name, niche, state, or county.
              </Dialog.Description>
            </div>
            <Dialog.Close className="press flex size-11 shrink-0 items-center justify-center rounded-full border border-line" aria-label="Close search">
              <X className="size-4" />
            </Dialog.Close>
          </div>
          <label className="relative mt-5 block">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Channel, niche, state, or county"
              className="h-12 w-full rounded-control border border-line bg-ink-soft pr-3 pl-10 text-sm text-cream"
            />
          </label>
          <ul className="mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto">
            {authError ? (
              <li className="text-sm text-cream" role="alert">{authError}</li>
            ) : null}
            {membersStatus === "loading" ? (
              <li className="text-sm text-muted">Loading creators…</li>
            ) : membersStatus === "auth" ? (
              <li className="text-sm text-muted">Verify via YouTube so search can read the member list.</li>
            ) : results.length === 0 ? (
              <li className="text-sm text-muted">No creators match that search.</li>
            ) : (
              results.map((creator) => (
                <li key={creator.id} className="rounded-control border border-line bg-ink-soft p-3 text-left">
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={`Open ${creator.channel}`}
                    onClick={() => setSelected(creator)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelected(creator);
                      }
                    }}
                    className="press cursor-pointer"
                  >
                    <p className="flex flex-wrap items-center gap-1 font-medium">
                      <span>{creator.channel}</span>
                      {creator.plus ? <PlusBadge /> : null}
                      {creator.foundingCreator ? <FoundingBadge /> : null}
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      {creator.name} · {bracketOf(creator.subscribers).label} · {creatorSubscriberSearch(creator)}
                    </p>
                    {creator.niches.length > 0 || creator.state || creator.county ? (
                      <p className="mt-1 text-sm text-muted">
                        {[
                          creator.county
                            ? /county/i.test(creator.county)
                              ? creator.county
                              : `${creator.county} County`
                            : null,
                          creator.state,
                          ...creator.niches,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    ) : null}
                  </div>
                  <ViewOnYouTubeLink channelId={creator.channelId} channelName={creator.channel} tone="dark" className="mt-3" />
                </li>
              ))
            )}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
      <Dialog.Root open={selected != null} onOpenChange={(next) => (next ? null : setSelected(null))}>
        <Dialog.Portal>
          <Dialog.Overlay className="overlay" />
          <Dialog.Content className="dashboard-panel rounded-card border border-line bg-ink p-5 text-cream shadow-card sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <Dialog.Title className="font-display text-2xl leading-tight">{selected?.channel ?? "Member"}</Dialog.Title>
              <Dialog.Close className="press flex size-11 shrink-0 items-center justify-center rounded-full border border-line" aria-label="Close member card">
                <X className="size-4" />
              </Dialog.Close>
            </div>
            <Dialog.Description className="sr-only">Member card</Dialog.Description>
            {selected ? (
              <div className="mt-4">
                <CardFace creator={selected} locked={!premium && isPlusChannel(selected.subscribers)} asHeading={false} />
              </div>
            ) : null}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </Dialog.Root>
  );
}
