import { FOUNDING_CREATOR_LABEL } from "@/lib/founding-creator";
import { cn } from "@/lib/cn";

/** Subtle early-adopter mark. Shown only when the founding rule matches. */
export function FoundingBadge({ className, size = "sm" }: { className?: string; size?: "sm" | "md" }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border border-accent/70 font-medium tracking-wide text-accent uppercase",
        size === "md" ? "px-2.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-[10px]",
        className,
      )}
      title={FOUNDING_CREATOR_LABEL}
    >
      {FOUNDING_CREATOR_LABEL}
    </span>
  );
}
