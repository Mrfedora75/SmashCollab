import { useEffect, useState } from "react";
import { Check, Copy, Download, Share2 } from "lucide-react";
import {
  SHARE_SITE_URL,
  renderShareCardBlob,
  renderShareCardDataUrl,
  shareCardFilename,
  shareCardTitle,
  shareOnFacebookUrl,
  shareOnXUrl,
  sharePostText,
  type ShareCardSpec,
} from "@/lib/share-cards";

export function ShareCardPanel({ spec }: { spec: ShareCardSpec }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(true);
  const postText = sharePostText(spec);
  const filename = shareCardFilename(spec);
  const title = shareCardTitle(spec);
  const specKey = JSON.stringify(spec);

  useEffect(() => {
    let cancelled = false;
    const nextSpec = JSON.parse(specKey) as ShareCardSpec;
    setBusy(true);
    setError("");
    setPreview(null);
    setBlob(null);
    void (async () => {
      try {
        const [nextBlob, nextPreview] = await Promise.all([renderShareCardBlob(nextSpec), renderShareCardDataUrl(nextSpec)]);
        if (cancelled) return;
        setBlob(nextBlob);
        setPreview(nextPreview);
      } catch {
        if (!cancelled) setError("Could not draw this card. Try again.");
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [specKey]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  function download() {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function shareNative() {
    if (!blob) return;
    const file = new File([blob], filename, { type: "image/png" });
    const payload: ShareData = { title, text: postText, url: SHARE_SITE_URL };
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ ...payload, files: [file] });
        return;
      }
      if (navigator.share) {
        await navigator.share(payload);
        return;
      }
      download();
    } catch (shareError) {
      if (shareError instanceof DOMException && shareError.name === "AbortError") return;
      download();
    }
  }

  async function copyPost() {
    try {
      await navigator.clipboard.writeText(postText);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-card border border-line bg-ink-soft p-4">
      <div className="overflow-hidden rounded-control border border-line bg-ink">
        {preview ? (
          <img src={preview} alt={title} className="block h-auto w-full" width={1200} height={630} />
        ) : (
          <div className="flex aspect-[1200/630] items-center justify-center text-sm text-muted">
            {busy ? "Drawing your card…" : error || "Card preview"}
          </div>
        )}
      </div>
      {error ? (
        <p className="mt-2 text-sm text-accent" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={!blob}
          onClick={download}
          className="press flex h-11 items-center justify-center gap-2 rounded-control bg-accent text-sm font-medium text-on-accent disabled:opacity-40"
        >
          <Download className="size-4" aria-hidden="true" />
          Download PNG
        </button>
        <button
          type="button"
          disabled={!blob}
          onClick={() => void shareNative()}
          className="press flex h-11 items-center justify-center gap-2 rounded-control border border-line text-sm disabled:opacity-40"
        >
          <Share2 className="size-4" aria-hidden="true" />
          Share
        </button>
        <a
          href={shareOnXUrl(postText)}
          target="_blank"
          rel="noopener noreferrer"
          className="press flex h-11 items-center justify-center rounded-control border border-line text-sm"
        >
          Share on X
        </a>
        <a
          href={shareOnFacebookUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="press flex h-11 items-center justify-center rounded-control border border-line text-sm"
        >
          Share on Facebook
        </a>
        <button
          type="button"
          onClick={() => void copyPost()}
          className="press col-span-2 flex h-11 items-center justify-center gap-2 rounded-control border border-line text-sm"
        >
          {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          {copied ? "Post text copied" : "Copy Post Text"}
        </button>
      </div>
    </div>
  );
}
