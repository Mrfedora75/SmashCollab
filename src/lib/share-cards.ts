/**
 * Client-side 1200×630 share graphics for Smash Collab.
 * Pure copy helpers live here so they can be unit-tested without a canvas.
 */
import { avgViewsFigure, subscriberCountLabel, subscriberFigure } from "@/lib/format";

export const SHARE_SITE_URL = "https://smashcollab.com";
export const SHARE_CARD_WIDTH = 1200;
export const SHARE_CARD_HEIGHT = 630;

export const SHARE_CARD_COLORS = {
  ink: "#141210",
  inkSoft: "#1e1b17",
  line: "#3a342c",
  cream: "#f4efe6",
  muted: "#a3988c",
  accent: "#e23b28",
  onAccent: "#fff8f4",
} as const;

export type ShareAudience = {
  subscribers: number;
  subscribersKnown?: boolean;
  subscribersHidden?: boolean;
  avgViews: number;
  avgViewsKnown?: boolean;
};

export type OpenForCollabsCard = {
  kind: "open";
  channel: string;
  displayName?: string;
  niches: string[];
  avatar?: string | null;
  audience: ShareAudience;
};

export type CollabLockedCard = {
  kind: "locked";
  creatorA: string;
  creatorB: string;
  nichesA?: string[];
  nichesB?: string[];
  avatarA?: string | null;
  avatarB?: string | null;
};

export type FoundingCreatorCard = {
  kind: "founding";
  channel: string;
  displayName?: string;
  niches: string[];
  avatar?: string | null;
};

export type ShareCardSpec = OpenForCollabsCard | CollabLockedCard | FoundingCreatorCard;

export function nicheLine(niches: string[] | undefined, limit = 3): string {
  const clean = (niches ?? []).map((item) => item.trim()).filter(Boolean);
  if (clean.length === 0) return "";
  return clean.slice(0, limit).join(" · ");
}

/** Subscriber + average-views line. Hidden / Unavailable never become 0. */
export function shareAudienceLine(audience: ShareAudience): string {
  const subs = subscriberCountLabel(audience);
  const views = avgViewsFigure({ avgViews: audience.avgViews, avgViewsKnown: audience.avgViewsKnown });
  const viewsLabel = views === "Unavailable" ? "Average views unavailable" : `${views} avg views`;
  return `${subs} · ${viewsLabel}`;
}

export function shareAudienceFigures(audience: ShareAudience): { subscribers: string; avgViews: string } {
  return {
    subscribers: subscriberFigure(audience),
    avgViews: avgViewsFigure({ avgViews: audience.avgViews, avgViewsKnown: audience.avgViewsKnown }),
  };
}

export function shareCardFilename(spec: ShareCardSpec): string {
  if (spec.kind === "open") return "smash-collab-open-for-collabs.png";
  if (spec.kind === "founding") return "smash-collab-founding-creator.png";
  return "smash-collab-collab-locked-in.png";
}

export function shareCardTitle(spec: ShareCardSpec): string {
  if (spec.kind === "open") return "Open for Collabs — Smash Collab";
  if (spec.kind === "founding") return "Founding Creator — Smash Collab";
  return "Collab Locked In! — Smash Collab";
}

export function sharePostText(spec: ShareCardSpec): string {
  if (spec.kind === "open") {
    const niches = nicheLine(spec.niches);
    const who = spec.channel.trim() || "I";
    return `${who} is open for collabs${niches ? ` (${niches})` : ""}. Find me on Smash Collab — ${SHARE_SITE_URL}`;
  }
  if (spec.kind === "founding") {
    const who = spec.channel.trim() || "I";
    return `${who} is a Founding Creator on Smash Collab — ${SHARE_SITE_URL}`;
  }
  return `${spec.creatorA} × ${spec.creatorB} — Collab Locked In! Coming soon. Matched on Smash Collab — ${SHARE_SITE_URL}`;
}

export function shareOnXUrl(text: string): string {
  return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
}

export function shareOnFacebookUrl(): string {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(SHARE_SITE_URL)}`;
}

export function wrapCanvasText(
  measure: (text: string) => number,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (measure(next) <= maxWidth) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = word;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && current) lines.push(current);
  if (lines.length === maxLines) {
    const last = lines[maxLines - 1] ?? "";
    if (measure(last) > maxWidth || words.join(" ") !== lines.join(" ")) {
      let clipped = last;
      while (clipped.length > 1 && measure(`${clipped}…`) > maxWidth) clipped = clipped.slice(0, -1);
      lines[maxLines - 1] = `${clipped}…`;
    }
  }
  return lines;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawFedora(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 32, size / 32);
  ctx.fillStyle = SHARE_CARD_COLORS.accent;
  ctx.beginPath();
  ctx.moveTo(0.6, 20.2);
  ctx.bezierCurveTo(6, 22.1, 10.6, 23, 16, 23);
  ctx.bezierCurveTo(21.4, 23, 26, 22.1, 31.4, 20.2);
  ctx.bezierCurveTo(26.4, 19.1, 21.4, 18.4, 16, 18.4);
  ctx.bezierCurveTo(10.6, 18.4, 5.6, 19.1, 0.6, 20.2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(8.4, 19.6);
  ctx.lineTo(8.4, 12.2);
  ctx.bezierCurveTo(8.4, 8.8, 10.7, 6.6, 13.1, 6.2);
  ctx.bezierCurveTo(14.1, 8.5, 14.9, 10, 16, 10);
  ctx.bezierCurveTo(17.1, 10, 17.9, 8.5, 18.9, 6.2);
  ctx.bezierCurveTo(21.3, 6.6, 23.6, 8.8, 23.6, 12.2);
  ctx.lineTo(23.6, 19.6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = SHARE_CARD_COLORS.ink;
  ctx.lineWidth = 1.45;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(9, 15.8);
  ctx.lineTo(23, 15.8);
  ctx.stroke();
  ctx.restore();
}

function drawAvatar(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource | null,
  initials: string,
  cx: number,
  cy: number,
  radius: number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (image) {
    ctx.drawImage(image, cx - radius, cy - radius, radius * 2, radius * 2);
  } else {
    ctx.fillStyle = SHARE_CARD_COLORS.inkSoft;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = SHARE_CARD_COLORS.cream;
    ctx.font = `650 ${Math.round(radius * 0.7)}px Fraunces, Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials, cx, cy + 2);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = SHARE_CARD_COLORS.accent;
  ctx.lineWidth = 6;
  ctx.stroke();
}

function initialsOf(name: string): string {
  const parts = name.replace(/^@/, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "SC";
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function paintBackground(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = SHARE_CARD_COLORS.ink;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);
  ctx.fillStyle = SHARE_CARD_COLORS.accent;
  ctx.fillRect(0, 0, 16, SHARE_CARD_HEIGHT);
  ctx.fillStyle = SHARE_CARD_COLORS.inkSoft;
  roundRect(ctx, 48, 40, SHARE_CARD_WIDTH - 88, SHARE_CARD_HEIGHT - 80, 28);
  ctx.fill();
}

function paintBrand(ctx: CanvasRenderingContext2D): void {
  drawFedora(ctx, 80, 62, 44);
  ctx.fillStyle = SHARE_CARD_COLORS.cream;
  ctx.font = "650 32px Fraunces, Georgia, serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Smash Collab", 136, 86);
}

function paintFooter(ctx: CanvasRenderingContext2D, tag: string): void {
  ctx.fillStyle = SHARE_CARD_COLORS.accent;
  roundRect(ctx, 80, 522, SHARE_CARD_WIDTH - 160, 72, 16);
  ctx.fill();
  ctx.fillStyle = SHARE_CARD_COLORS.onAccent;
  ctx.font = "600 26px Outfit, ui-sans-serif, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(tag, SHARE_CARD_WIDTH / 2, 558);
}

function paintKicker(ctx: CanvasRenderingContext2D, text: string): void {
  ctx.fillStyle = SHARE_CARD_COLORS.accent;
  ctx.font = "600 22px Outfit, ui-sans-serif, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text.toUpperCase(), 80, 150);
}

async function loadAvatar(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const image = new Image();
    if (!src.startsWith("data:")) image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

async function ensureFonts(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  try {
    await Promise.all([
      document.fonts.load("650 64px Fraunces"),
      document.fonts.load("650 32px Fraunces"),
      document.fonts.load("600 26px Outfit"),
      document.fonts.load("500 28px Outfit"),
    ]);
    await document.fonts.ready;
  } catch {
    // System fallbacks still draw a readable card.
  }
}

function fitHeadline(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, start: number, min: number): number {
  let size = start;
  ctx.font = `650 ${size}px Fraunces, Georgia, serif`;
  while (size > min && ctx.measureText(text).width > maxWidth) {
    size -= 2;
    ctx.font = `650 ${size}px Fraunces, Georgia, serif`;
  }
  return size;
}

export async function drawShareCard(canvas: HTMLCanvasElement, spec: ShareCardSpec): Promise<void> {
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");
  await ensureFonts();
  paintBackground(ctx);
  paintBrand(ctx);

  if (spec.kind === "open") {
    paintKicker(ctx, "Open for Collabs");
    const avatar = await loadAvatar(spec.avatar);
    drawAvatar(ctx, avatar, initialsOf(spec.displayName || spec.channel), 168, 292, 72);
    const textX = 268;
    const maxWidth = 820;
    const size = fitHeadline(ctx, spec.channel, maxWidth, 64, 36);
    ctx.fillStyle = SHARE_CARD_COLORS.cream;
    ctx.font = `650 ${size}px Fraunces, Georgia, serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(spec.channel, textX, 268);
    const niches = nicheLine(spec.niches) || "YouTube creator";
    ctx.fillStyle = SHARE_CARD_COLORS.muted;
    ctx.font = "500 28px Outfit, ui-sans-serif, sans-serif";
    ctx.fillText(niches, textX, 318);
    const figures = shareAudienceFigures(spec.audience);
    ctx.fillStyle = SHARE_CARD_COLORS.cream;
    ctx.font = "650 36px Fraunces, Georgia, serif";
    ctx.fillText(figures.subscribers, textX, 384);
    ctx.fillText(figures.avgViews, textX + 280, 384);
    ctx.fillStyle = SHARE_CARD_COLORS.muted;
    ctx.font = "500 20px Outfit, ui-sans-serif, sans-serif";
    ctx.fillText("Subscribers", textX, 416);
    ctx.fillText("Avg views", textX + 280, 416);
    paintFooter(ctx, "Find me on Smash Collab — smashcollab.com");
    return;
  }

  if (spec.kind === "founding") {
    paintKicker(ctx, "Founding Creator");
    const avatar = await loadAvatar(spec.avatar);
    drawAvatar(ctx, avatar, initialsOf(spec.displayName || spec.channel), 168, 292, 72);
    const textX = 268;
    const size = fitHeadline(ctx, spec.channel, 820, 64, 36);
    ctx.fillStyle = SHARE_CARD_COLORS.cream;
    ctx.font = `650 ${size}px Fraunces, Georgia, serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(spec.channel, textX, 268);
    ctx.fillStyle = SHARE_CARD_COLORS.muted;
    ctx.font = "500 28px Outfit, ui-sans-serif, sans-serif";
    ctx.fillText(nicheLine(spec.niches) || "Early Smash Collab creator", textX, 318);
    ctx.fillStyle = SHARE_CARD_COLORS.cream;
    ctx.font = "650 32px Fraunces, Georgia, serif";
    ctx.fillText("Founding Creator — Smash Collab", textX, 384);
    paintFooter(ctx, "Founding Creator — Smash Collab · smashcollab.com");
    return;
  }

  paintKicker(ctx, "Collab Locked In!");
  ctx.fillStyle = SHARE_CARD_COLORS.cream;
  ctx.font = "650 36px Fraunces, Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText("Coming soon", SHARE_CARD_WIDTH / 2, 196);

  const [imageA, imageB] = await Promise.all([loadAvatar(spec.avatarA), loadAvatar(spec.avatarB)]);
  drawAvatar(ctx, imageA, initialsOf(spec.creatorA), 300, 310, 70);
  drawAvatar(ctx, imageB, initialsOf(spec.creatorB), 900, 310, 70);

  ctx.fillStyle = SHARE_CARD_COLORS.accent;
  ctx.font = "650 56px Fraunces, Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("×", SHARE_CARD_WIDTH / 2, 310);

  const nameA = fitHeadline(ctx, spec.creatorA, 340, 32, 20);
  ctx.fillStyle = SHARE_CARD_COLORS.cream;
  ctx.font = `650 ${nameA}px Fraunces, Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(spec.creatorA, 300, 420);
  const nameB = fitHeadline(ctx, spec.creatorB, 340, 32, 20);
  ctx.font = `650 ${nameB}px Fraunces, Georgia, serif`;
  ctx.fillText(spec.creatorB, 900, 420);

  ctx.fillStyle = SHARE_CARD_COLORS.muted;
  ctx.font = "500 20px Outfit, ui-sans-serif, sans-serif";
  const nichesA = nicheLine(spec.nichesA, 2);
  const nichesB = nicheLine(spec.nichesB, 2);
  if (nichesA) ctx.fillText(nichesA, 300, 454);
  if (nichesB) ctx.fillText(nichesB, 900, 454);

  paintFooter(ctx, "Matched on Smash Collab — smashcollab.com");
}

function withoutAvatars(spec: ShareCardSpec): ShareCardSpec {
  if (spec.kind === "locked") return { ...spec, avatarA: null, avatarB: null };
  return { ...spec, avatar: null };
}

async function canvasPng(spec: ShareCardSpec): Promise<{ blob: Blob; dataUrl: string }> {
  const canvas = document.createElement("canvas");
  await drawShareCard(canvas, spec);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not make the PNG.");
  return { blob, dataUrl: canvas.toDataURL("image/png") };
}

export async function renderShareCardBlob(spec: ShareCardSpec): Promise<Blob> {
  try {
    return (await canvasPng(spec)).blob;
  } catch {
    return (await canvasPng(withoutAvatars(spec))).blob;
  }
}

export async function renderShareCardDataUrl(spec: ShareCardSpec): Promise<string> {
  try {
    return (await canvasPng(spec)).dataUrl;
  } catch {
    return (await canvasPng(withoutAvatars(spec))).dataUrl;
  }
}
