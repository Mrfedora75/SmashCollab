import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import { cn } from "@/lib/cn";

/** Public channel page. The id is encoded; nothing else is added to the URL. */
export function youtubeChannelHref(channelId: string | null | undefined): string | null {
  if (typeof channelId !== "string") return null;
  const id = channelId.trim();
  if (!id) return null;
  return `https://www.youtube.com/channel/${encodeURIComponent(id)}`;
}

export function viewOnYouTubeLabel(channelName: string): string {
  const name = channelName.trim() || "this channel";
  return `View ${name} on YouTube (opens in new tab)`;
}

/**
 * Neutral text link to a channel page. Renders nothing when there is no channel id.
 * Stops the click (and the pointer/key event that would start it) so a parent card
 * that navigates or swipes does not also activate.
 */
export function ViewOnYouTubeLink({
  channelId,
  channelName,
  tone = "light",
  className,
}: {
  channelId?: string | null;
  channelName: string;
  /** Cream cards use the light outline; dark app surfaces use the ink outline. */
  tone?: "light" | "dark";
  className?: string;
}) {
  const href = youtubeChannelHref(channelId);
  if (!href) return null;

  const stop = (event: MouseEvent | PointerEvent | KeyboardEvent) => {
    event.stopPropagation();
  };

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={viewOnYouTubeLabel(channelName)}
      draggable={false}
      onClick={stop}
      onPointerDown={stop}
      onKeyDown={stop}
      className={cn(
        "press inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-control border px-3 text-center text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current",
        tone === "dark" ? "border-line text-cream" : "border-cream-deep text-ink-text",
        className,
      )}
    >
      View on YouTube
    </a>
  );
}
