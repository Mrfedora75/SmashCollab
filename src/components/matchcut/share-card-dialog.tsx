import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { ShareCardPanel } from "@/components/matchcut/share-card-panel";
import type { ShareCardSpec } from "@/lib/share-cards";

export function ShareCardDialog({
  spec,
  open,
  onOpenChange,
}: {
  spec: ShareCardSpec | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog.Root open={open && spec != null} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" style={{ zIndex: 64 }} />
        <Dialog.Content
          className="dashboard-panel rounded-card border border-line bg-ink p-5 text-cream shadow-card sm:p-6"
          style={{ zIndex: 65 }}
          aria-describedby={undefined}
        >
          <div className="flex items-start justify-between gap-3">
            <Dialog.Title className="font-display text-3xl leading-tight">
              {spec?.kind === "locked" ? "Collab Locked In!" : spec?.kind === "founding" ? "Founding Creator" : "Open for Collabs"}
            </Dialog.Title>
            <Dialog.Close className="press flex size-11 items-center justify-center rounded-full border border-line" aria-label="Close share card">
              <X className="size-4" />
            </Dialog.Close>
          </div>
          <p className="mt-2 text-sm text-muted">Download the graphic or share it. Every post points back to smashcollab.com.</p>
          {spec ? (
            <div className="mt-4">
              <ShareCardPanel spec={spec} />
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
