import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { CONTACT_EMAIL } from "@/components/site-footer";
import { DELETE_CONFIRM_WORD, deleteOwnAccount, isDeleteConfirmation } from "@/lib/delete-account";
import { describeAuthError } from "@/lib/firebase-user";

/** Danger-zone block used in Settings and My Profile. */
export function DeleteAccountSection() {
  const [open, setOpen] = useState(false);
  return (
    <section className="mt-6 rounded-card border border-accent/40 bg-ink-soft p-4">
      <h2 className="text-sm font-medium text-accent">Delete account</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        Permanently remove your Smash Collab profile, collabs, matches, and messages. This cannot be undone.
      </p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press mt-3 h-11 rounded-control border border-accent px-4 text-sm font-medium text-accent"
      >
        Delete account
      </button>
      <DeleteAccountModal open={open} onOpenChange={setOpen} />
    </section>
  );
}

function DeleteAccountModal({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = isDeleteConfirmation(typed);

  function close(next: boolean) {
    if (busy) return;
    if (!next) {
      setTyped("");
      setError(null);
    }
    onOpenChange(next);
  }

  return (
    <Dialog.Root open={open} onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay className="confirm-scrim" />
        <Dialog.Content className="confirm-panel rounded-card border border-line bg-ink p-5 shadow-card">
          <Dialog.Title className="font-display text-3xl leading-tight">Delete your account?</Dialog.Title>
          <Dialog.Description className="mt-3 text-sm leading-relaxed text-muted">
            This permanently deletes your Smash Collab account. You will lose:
          </Dialog.Description>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-relaxed text-cream/90">
            <li>Your creator profile, photo, bio, and niches</li>
            <li>Your YouTube connection stored on Smash Collab</li>
            <li>Passes, collab requests, matches, and messages</li>
            <li>Plus status saved on this site (the Plus cookie is cleared)</li>
          </ul>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            If you have an active Plus subscription, cancel it in Stripe / your billing receipt so you are not charged again.
            Deleting the account does not cancel Stripe billing by itself. Stripe may keep payment records it is legally required
            to keep.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Type <span className="font-medium text-cream">{DELETE_CONFIRM_WORD}</span> to confirm. If Google asks, sign in again
            so we know it is you.
          </p>
          <label className="mt-4 block text-sm" htmlFor="delete-account-confirm">
            Confirmation
            <input
              id="delete-account-confirm"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              className="mt-1 h-11 w-full rounded-control border border-line bg-ink-soft px-3 text-sm text-cream"
            />
          </label>
          {error ? (
            <p className="mt-3 text-sm text-accent" role="alert">
              {error}{" "}
              <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>
            </p>
          ) : null}
          <div className="mt-6 flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => close(false)}
              className="press h-11 rounded-control border border-line px-4 text-sm disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!ready || busy}
              onClick={() => {
                if (!ready || busy) return;
                setBusy(true);
                setError(null);
                void deleteOwnAccount(typed).catch((err) => {
                  setBusy(false);
                  setError(describeAuthError(err));
                });
              }}
              className="press h-11 rounded-control bg-accent px-4 text-sm font-medium text-on-accent disabled:opacity-40"
            >
              {busy ? "Deleting…" : "Delete account"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
