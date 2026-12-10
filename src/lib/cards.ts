import { brandPaths } from "@/lib/brandPaths";
import { setPngDpi } from "@/lib/png";
import { drawQr } from "@/lib/qr";
import { safeImageSrc } from "@/lib/safeImage";
import type { LinkType } from "@/lib/types";

export type CardStyle = "light" | "dark";
export type PhotoSize = "s" | "m" | "l";
/** "panel" fills the business card's left side; the desk card treats every visible option as "above". */
export type PhotoPosition = "beside" | "above" | "panel" | "none";

export interface PersonCard {
  name: string;
  headline: string;
  roles: string[];
  /** What the QR encodes. */
  url: string;
  /** Printed only when showLink is on, e.g. "helloqr.vercel.app/kunal". */
  displayUrl: string;
  /** Typed-in fallback for people who can't scan; off by default. */
  showLink: boolean;
  accent: string;
  photo: HTMLImageElement | null;
  initials: string;
  style: CardStyle;
  photoInQr: boolean;
  photoSize: PhotoSize;
  photoPosition: PhotoPosition;
  accentBar: boolean;
  /** Monochrome icons of the linked profiles; empty to hide the row. */
  linkTypes: LinkType[];
  /** "email · phone", or "" to hide. */
  contact: string;
}

// ---------- fonts ----------

function cssVar(name: string, fallback: string) {
  if (typeof document === "undefined") {
    return fallback;
  }
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** The owner's chosen font style; null means the site's own fonts. */
let fontChoice: { heading: string; headingWeight: number; body: string } | null = null;

export function setCardFont(font: { heading: string; headingWeight: number; body: string } | null) {
  fontChoice = font;
}

const sans = () => fontChoice?.body ?? cssVar("--font-inter", "sans-serif");
const display = () => fontChoice?.heading ?? cssVar("--font-jakarta", "sans-serif");
const nameWeight = () => fontChoice?.headingWeight ?? 800;

export async function loadCardFonts() {
  const specs = [`400 40px ${sans()}`, `500 40px ${sans()}`, `${nameWeight()} 40px ${display()}`, `700 40px ${serif()}`, `italic 400 40px ${serif()}`, `400 40px ${script()}`, `800 40px ${cssVar("--font-jakarta", "sans-serif")}`];
  await Promise.all(specs.map((spec) => document.fonts.load(spec).catch(() => [])));
}

// ---------- helpers ----------

function palette(style: CardStyle) {
  return style === "dark"
    ? { bg: "#0a0a0a", ink: "#fafafa", text: "#d4d4d8", muted: "#a1a1aa", faint: "#71717a", tile: "#1c1c1f" }
    : { bg: "#ffffff", ink: "#09090b", text: "#3f3f46", muted: "#71717a", faint: "#a1a1aa", tile: "#f4f4f5" };
}

function setSpacing(ctx: CanvasRenderingContext2D, px: number) {
  if ("letterSpacing" in ctx) {
    ctx.letterSpacing = `${px}px`;
  }
}

/** Single line that shrinks to fit, down to `min`. */
function fitLine(ctx: CanvasRenderingContext2D, text: string, family: string, weight: number, size: number, min: number, maxWidth: number) {
  let px = size;
  ctx.font = `${weight} ${px}px ${family}`;
  while (px > min && ctx.measureText(text).width > maxWidth) {
    px -= 1;
    ctx.font = `${weight} ${px}px ${family}`;
  }
  return px;
}

/**
 * Like fitLine, but truncates with an ellipsis if even the minimum size is too wide.
 * Leaves ctx.font at the size used and returns it, so callers draw at the size that was measured.
 */
function fitOrClip(ctx: CanvasRenderingContext2D, text: string, family: string, weight: number, size: number, min: number, maxWidth: number) {
  const px = fitLine(ctx, text, family, weight, size, min, maxWidth);
  let out = text;
  while (out.length > 1 && ctx.measureText(out).width > maxWidth) {
    out = `${out.slice(0, -2).trimEnd()}…`;
  }
  return { text: out, size: px };
}

/** Cover-fits the (square) photo, or the accent colour with initials, into any rectangle. */
function photoRect(ctx: CanvasRenderingContext2D, card: Pick<PersonCard, "photo" | "initials" | "accent">, x: number, y: number, w: number, h: number) {
  if (card.photo) {
    const iw = card.photo.naturalWidth || card.photo.width;
    const ih = card.photo.naturalHeight || card.photo.height;
    const scale = Math.max(w / iw, h / ih);
    const sw = w / scale;
    const sh = h / scale;
    ctx.drawImage(card.photo, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
    return;
  }
  ctx.fillStyle = card.accent;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#ffffff";
  const size = Math.min(w, h) * 0.36;
  ctx.font = `500 ${size}px ${sans()}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(card.initials, x + w / 2, y + h / 2 + size * 0.04);
  ctx.textBaseline = "alphabetic";
}

function avatar(ctx: CanvasRenderingContext2D, card: Pick<PersonCard, "photo" | "initials" | "accent">, cx: number, cy: number, r: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  photoRect(ctx, card, cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
}

/** Monochrome profile icon on a soft tile, matching the web card. */
function icon(ctx: CanvasRenderingContext2D, type: LinkType, x: number, y: number, size: number, p: ReturnType<typeof palette> & { cutout?: string }) {
  ctx.save();
  ctx.fillStyle = p.tile;
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, size * 0.26);
  ctx.fill();
  const g = size * 0.56;
  const gx = x + (size - g) / 2;
  const gy = y + (size - g) / 2;
  ctx.fillStyle = p.ink;
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = g * 0.08;
  const brand = brandPaths[type];
  if (brand) {
    ctx.translate(gx, gy);
    ctx.scale(g / 24, g / 24);
    ctx.fill(new Path2D(brand.path));
  } else if (type === "linkedin") {
    ctx.beginPath();
    ctx.roundRect(gx, gy, g, g, g * 0.18);
    ctx.fill();
    // The letters are cut out of the square, so they take the colour behind the chip.
    ctx.fillStyle = p.cutout ?? p.tile;
    ctx.font = `700 ${g * 0.62}px Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("in", gx + g / 2, gy + g / 2 + g * 0.04);
  } else if (type === "email") {
    ctx.beginPath();
    ctx.roundRect(gx, gy + g * 0.16, g, g * 0.68, g * 0.1);
    ctx.moveTo(gx + g * 0.06, gy + g * 0.24);
    ctx.lineTo(gx + g / 2, gy + g * 0.55);
    ctx.lineTo(gx + g * 0.94, gy + g * 0.24);
    ctx.stroke();
  } else if (type === "website") {
    ctx.beginPath();
    ctx.arc(gx + g / 2, gy + g / 2, g / 2 - ctx.lineWidth, 0, Math.PI * 2);
    ctx.moveTo(gx, gy + g / 2);
    ctx.lineTo(gx + g, gy + g / 2);
    ctx.ellipse(gx + g / 2, gy + g / 2, g * 0.2, g / 2 - ctx.lineWidth, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.font = `600 ${g}px ${sans()}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("↗", gx + g / 2, gy + g / 2);
  }
  ctx.restore();
}

function iconRow(ctx: CanvasRenderingContext2D, types: LinkType[], x: number, y: number, size: number, gap: number, maxWidth: number, p: ReturnType<typeof palette>, align: "left" | "center") {
  const unique = [...new Set(types)];
  const fit = Math.max(1, Math.floor((maxWidth + gap) / (size + gap)));
  // Icons on paper can't be tapped; they only say where to find you, so the first six (in the
  // owner's order) are enough and keep the row calm.
  const shown = unique.slice(0, Math.min(fit, 6));
  const rowW = shown.length * size + (shown.length - 1) * gap;
  const start = align === "center" ? x - rowW / 2 : x;
  shown.forEach((type, i) => icon(ctx, type, start + i * (size + gap), y, size, p));
}

/** On dark cards the code sits on a white rounded tile; on light cards it is printed directly. */
function qrBlock(
  ctx: CanvasRenderingContext2D,
  card: Pick<PersonCard, "url" | "photo" | "initials" | "accent" | "photoInQr">,
  style: CardStyle,
  x: number,
  y: number,
  side: number,
) {
  const pad = style === "dark" ? side * 0.06 : 0;
  if (style === "dark") {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(x, y, side, side, side * 0.05);
    ctx.fill();
  }
  // Light cards still get a 2-module quiet zone: some scanners refuse a code printed edge to edge.
  drawQr(ctx, card.url, x + pad, y + pad, side - pad * 2, {
    quiet: style === "dark" ? 1 : 2,
    center: card.photoInQr ? { image: card.photo, initials: card.initials, color: card.accent } : null,
  });
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign) {
  ctx.font = `500 ${size}px ${sans()}`;
  setSpacing(ctx, size * 0.14);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(text.toUpperCase(), x, y);
  setSpacing(ctx, 0);
}

interface TextBlock {
  name: string;
  nameSize: number;
  headlineLines: string[];
  headlineSize: number;
  roleLines: string[];
  rolesSize: number;
  height: number;
}

const ROLE_SEP = "  ·  ";

/**
 * Roles as whole items on as few lines as fit `maxWidth`, never cut mid-item: an item only moves to
 * the next line. Shrinks the font down to `min` before using a third line; null when even that fails.
 */
function roleLines(ctx: CanvasRenderingContext2D, roles: string[], size: number, min: number, maxWidth: number): { lines: string[]; size: number } | null {
  for (const maxLines of [2, 3]) {
    for (let px = size; px >= min; px -= 1) {
      ctx.font = `500 ${px}px ${sans()}`;
      const lines: string[] = [];
      let line = "";
      let ok = true;
      for (const role of roles) {
        const next = line ? `${line}${ROLE_SEP}${role}` : role;
        if (ctx.measureText(next).width <= maxWidth) {
          line = next;
        } else if (line && ctx.measureText(role).width <= maxWidth) {
          lines.push(line);
          line = role;
        } else {
          ok = false;
          break;
        }
      }
      if (ok && line) {
        lines.push(line);
      }
      if (ok && lines.length <= maxLines) {
        return { lines, size: px };
      }
    }
  }
  return null;
}

/**
 * Measures name, headline and roles for a column. The headline stays on one line, shrinking to fit
 * (an ellipsis only as a last resort); roles are never cut, they wrap by item. When the column is
 * too short, everything shrinks first and the roles are dropped only as a last resort.
 */
function layoutText(
  ctx: CanvasRenderingContext2D,
  card: PersonCard,
  width: number,
  maxHeight: number,
  sizes: { name: number; nameMin: number; headline: number; roles: number },
): TextBlock {
  const roles = card.roles.map((r) => r.trim()).filter(Boolean);
  const attempt = (withRoles: boolean, scale: number): TextBlock | null => {
    const fittedName = fitOrClip(ctx, card.name, display(), nameWeight(), sizes.name * scale, sizes.nameMin, width);
    let headlineLines: string[] = [];
    let headlineSize = sizes.headline * scale;
    if (card.headline) {
      const fitted = fitOrClip(ctx, card.headline, sans(), 400, headlineSize, headlineSize * 0.62, width);
      headlineLines = [fitted.text];
      headlineSize = fitted.size;
    }
    let lines: string[] = [];
    let rolesSize = sizes.roles * scale;
    if (withRoles && roles.length) {
      const fitted = roleLines(ctx, roles, rolesSize, rolesSize * 0.8, width);
      if (!fitted) {
        return null;
      }
      lines = fitted.lines;
      rolesSize = fitted.size;
    }
    const height =
      fittedName.size * 1.05 +
      (headlineLines.length ? headlineSize * 0.5 + headlineSize * 1.35 : 0) +
      (lines.length ? rolesSize * 0.7 + lines.length * rolesSize * 1.4 : 0);
    return { name: fittedName.text, nameSize: fittedName.size, headlineLines, headlineSize, roleLines: lines, rolesSize, height };
  };
  for (const [withRoles, scale] of [
    [true, 1],
    [true, 0.9],
    [true, 0.8],
    [false, 1],
    [false, 0.85],
  ] as const) {
    const block = attempt(withRoles, scale);
    if (block && block.height <= maxHeight) {
      return block;
    }
  }
  return attempt(false, 0.75)!;
}

function drawText(ctx: CanvasRenderingContext2D, block: TextBlock, x: number, top: number, p: ReturnType<typeof palette>, align: CanvasTextAlign) {
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  let y = top + block.nameSize * 0.82;
  ctx.fillStyle = p.ink;
  ctx.font = `${nameWeight()} ${block.nameSize}px ${display()}`;
  setSpacing(ctx, -block.nameSize * 0.03);
  ctx.fillText(block.name, x, y);
  setSpacing(ctx, 0);
  y += block.nameSize * 0.23;
  if (block.headlineLines.length) {
    ctx.font = `400 ${block.headlineSize}px ${sans()}`;
    ctx.fillStyle = p.text;
    y += block.headlineSize * 0.5;
    for (const line of block.headlineLines) {
      y += block.headlineSize * 1.1;
      ctx.fillText(line, x, y);
      y += block.headlineSize * 0.25;
    }
  }
  if (block.roleLines.length) {
    ctx.font = `500 ${block.rolesSize}px ${sans()}`;
    ctx.fillStyle = p.muted;
    y += block.rolesSize * 0.7;
    for (const line of block.roleLines) {
      y += block.rolesSize * 1.05;
      ctx.fillText(line, x, y);
      y += block.rolesSize * 0.35;
    }
  }
}

/** The typed link, only when the owner turned on "Show my link". Returns whether it drew. */
function linkLine(ctx: CanvasRenderingContext2D, card: Pick<PersonCard, "showLink" | "displayUrl">, x: number, baseline: number, size: number, align: CanvasTextAlign, maxW: number, color: string) {
  if (!card.showLink) {
    return false;
  }
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  ctx.fillText(fitOrClip(ctx, card.displayUrl, sans(), 500, size, size * 0.75, maxW).text, x, baseline);
  return true;
}

/**
 * "Scan to connect" under the code, centred on `cx`. The cards carry no HelloQR branding; the label
 * sits a little lower than `y` so it stays centred in the space each layout leaves below the code.
 */
function scanSignoff(ctx: CanvasRenderingContext2D, cx: number, y: number, size: number, labelColor: string) {
  label(ctx, "Scan to connect", cx, y + size * 0.9, size, labelColor, "center");
}

// ---------- layouts ----------

/**
 * The business card: the whole 90 × 60 mm card, laid out at 1050 × 700. Backgrounds run to the
 * edges; text, photos, codes, tiles and frames stay at least POCKET_SAFE in (5 mm on the card).
 */
export const POCKET = { width: 1050, height: 700 };
/** 5 mm on the 1050 px wide business card, rounded up. */
const POCKET_SAFE = 64;

const mmToPx = (mm: number) => Math.round((mm / 25.4) * PRINT_DPI);

/** Print resolution of every downloaded card. */
export const PRINT_DPI = 300;

/** Business card print file: 90 × 60 mm, with everything that matters inside the central 80 × 50 mm. */
export const POCKET_PRINT = { widthMm: 90, heightMm: 60, safeMm: 5 };

/** Downloads are drawn at twice the preview's resolution: 600 dpi print files. */
export const DOWNLOAD_SCALE = 2;

const widthProp = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "width");
const heightProp = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "height");

/**
 * A canvas the card layouts can draw on unchanged at `scale` times the resolution: the sizes they set
 * are multiplied, their context is pre-scaled, and shadows (which a canvas transform doesn't scale)
 * are scaled too. The layouts keep thinking in their own design pixels.
 */
export function scaledCanvas(scale: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  if (scale === 1 || !widthProp?.set || !heightProp?.set) {
    return c;
  }
  let w = 300;
  let h = 150;
  Object.defineProperty(c, "width", { get: () => w, set: (v: number) => { w = v; widthProp.set!.call(c, Math.round(v * scale)); } });
  Object.defineProperty(c, "height", { get: () => h, set: (v: number) => { h = v; heightProp.set!.call(c, Math.round(v * scale)); } });
  const getContext = c.getContext.bind(c) as (id: "2d") => CanvasRenderingContext2D | null;
  (c as { getContext: unknown }).getContext = (id: "2d") => {
    const ctx = getContext(id)!;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const proto = CanvasRenderingContext2D.prototype;
    for (const key of ["shadowBlur", "shadowOffsetX", "shadowOffsetY"] as const) {
      const d = Object.getOwnPropertyDescriptor(proto, key)!;
      Object.defineProperty(ctx, key, { configurable: true, get: () => d.get!.call(ctx) / scale, set: (v: number) => d.set!.call(ctx, v * scale) });
    }
    return ctx;
  };
  return c;
}

/**
 * Draws a business-card design (laid out at POCKET size) into the 90 × 60 mm print file: 300 dpi for
 * the preview, `scale` times that for a download.
 */
export function renderPocketPrint(canvas: HTMLCanvasElement, draw: (c: HTMLCanvasElement) => void, scale = 1) {
  const inner = scaledCanvas(scale);
  draw(inner);
  canvas.width = mmToPx(POCKET_PRINT.widthMm) * scale;
  canvas.height = mmToPx(POCKET_PRINT.heightMm) * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  // The design's own bitmap, not its logical size, is what gets drawn.
  ctx.drawImage(inner, 0, 0, canvas.width, canvas.height);
}
/** A6 portrait at 300 dpi: desk card, lanyard or event poster. */
export const POSTER = { width: 1240, height: 1748 };

// Sizes are in 300 dpi pixels: 25 px is about 6 pt, the smallest comfortable size on a printed card.
const POCKET_RADIUS: Record<PhotoSize, number> = { s: 40, m: 56, l: 74 };
const ABOVE_RADIUS: Record<PhotoSize, number> = { s: 36, m: 48, l: 60 };
const PANEL_WIDTH: Record<PhotoSize, number> = { s: 230, m: 280, l: 330 };
const POSTER_RADIUS: Record<PhotoSize, number> = { s: 80, m: 112, l: 150 };

export function renderPocketCard(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POCKET;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const p = palette(card.style);
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, W, H);

  const panel = card.photoPosition === "panel";
  const panelW = panel ? PANEL_WIDTH[card.photoSize] : 0;
  if (panel) {
    photoRect(ctx, card, 0, 0, panelW, H);
  } else if (card.accentBar) {
    ctx.fillStyle = card.accent;
    ctx.fillRect(0, 0, 12, H);
  }
  if (panel && card.accentBar) {
    ctx.fillStyle = card.accent;
    ctx.fillRect(panelW, 0, 8, H);
  }

  // QR column on the right; smaller beside a photo panel so the text keeps room.
  const side = panel ? 230 : 290;
  const marginR = POCKET_SAFE;
  const qx = W - side - marginR;
  const qy = Math.round((H - side) / 2) - 28;
  qrBlock(ctx, card, card.style, qx, qy, side);
  scanSignoff(ctx, qx + side / 2, qy + side + 52, 18, p.muted);

  const left = panel ? panelW + 48 : POCKET_SAFE + 12;
  const colW = qx - (panel ? 44 : 56) - left;
  const bottom = H - POCKET_SAFE;

  // Bottom block: icons, contact line, address — stacked upwards from the bottom margin.
  let bottomTop = bottom - 22;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  linkLine(ctx, card, left, bottom, 23, "left", colW, p.muted);
  if (card.contact) {
    ctx.fillStyle = p.text;
    const contact = fitOrClip(ctx, card.contact, sans(), 400, 26, 20, colW).text;
    ctx.fillText(contact, left, bottomTop - 16);
    bottomTop -= 50;
  }
  if (card.linkTypes.length) {
    const size = 42;
    iconRow(ctx, card.linkTypes, left, bottomTop - size - 4, size, 10, colW, p, "left");
    bottomTop -= size + 22;
  }

  // Top block: photo (above or beside) and the text, fitted into the space left.
  const top = POCKET_SAFE;
  const space = bottomTop - top - 24;
  if (card.photoPosition === "above") {
    const r = ABOVE_RADIUS[card.photoSize];
    const block = layoutText(ctx, card, colW, space - r * 2 - 26, { name: 50, nameMin: 28, headline: 28, roles: 27 });
    const groupTop = top + Math.max(0, (space - (r * 2 + 26 + block.height)) / 2);
    avatar(ctx, card, left + r, groupTop + r, r);
    drawText(ctx, block, left, groupTop + r * 2 + 26, p, "left");
  } else if (card.photoPosition === "beside") {
    const r = POCKET_RADIUS[card.photoSize];
    const textX = left + r * 2 + 28;
    const textW = colW - r * 2 - 28;
    const block = layoutText(ctx, card, textW, space, { name: 46, nameMin: 28, headline: 27, roles: 26 });
    const blockH = Math.max(block.height, r * 2);
    const blockTop = top + Math.max(0, (space - blockH) / 2);
    avatar(ctx, card, left + r, blockTop + blockH / 2, r);
    drawText(ctx, block, textX, blockTop + (blockH - block.height) / 2, p, "left");
  } else {
    const block = layoutText(ctx, card, colW, space, { name: 56, nameMin: 30, headline: 30, roles: 29 });
    drawText(ctx, block, left, top + Math.max(0, (space - block.height) / 2), p, "left");
  }
}

export function renderPoster(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POSTER;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const p = palette(card.style);
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, W, H);
  if (card.accentBar) {
    ctx.fillStyle = card.accent;
    ctx.fillRect(0, 0, W, 18);
  }

  const textW = W - 220;
  let y = 140;
  if (card.photoPosition !== "none") {
    const r = POSTER_RADIUS[card.photoSize];
    avatar(ctx, card, W / 2, y + r, r);
    y += r * 2 + 56;
  } else {
    y += 40;
  }
  const block = layoutText(ctx, card, textW, 330, { name: 78, nameMin: 42, headline: 38, roles: 36 });
  drawText(ctx, block, W / 2, y, p, "center");
  y += block.height + 40;

  if (card.linkTypes.length) {
    iconRow(ctx, card.linkTypes, W / 2, y, 58, 16, textW, p, "center");
    y += 58 + 30;
  }
  if (card.contact) {
    ctx.fillStyle = p.text;
    ctx.textAlign = "center";
    const contact = fitOrClip(ctx, card.contact, sans(), 400, 30, 20, textW).text;
    ctx.fillText(contact, W / 2, y + 24);
    y += 60;
  }

  // The code takes whatever height is left above the label and address.
  const reserved = 290;
  const side = Math.max(420, Math.min(620, H - reserved - (y + 30)));
  const qy = Math.min(y + 30, H - reserved - side);
  qrBlock(ctx, card, card.style, (W - side) / 2, qy, side);
  scanSignoff(ctx, W / 2, qy + side + 70, 24, p.muted);

  linkLine(ctx, card, W / 2, H - 80, 32, "center", W - 200, p.muted);
}

// ---------- bento layouts ----------

function bentoPalette(style: CardStyle) {
  return style === "dark"
    ? { canvas: "#101018", tile: "#191924", chip: "#232331", ink: "#f4f4f7", text: "#c9c9d6", muted: "#9a9aad", faint: "#6f6f84", bg: "#191924" }
    : { canvas: "#f8f7f4", tile: "#ffffff", chip: "#f0eeeb", ink: "#1a1a2e", text: "#3d3d56", muted: "#6b6b80", faint: "#9898a8", bg: "#ffffff" };
}

function bentoTile(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, radius: number, style: CardStyle) {
  ctx.save();
  if (style === "light") {
    ctx.shadowColor = "rgba(26,26,46,0.07)";
    ctx.shadowBlur = radius * 0.8;
    ctx.shadowOffsetY = radius * 0.12;
  }
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.restore();
}

function roundedPhoto(ctx: CanvasRenderingContext2D, card: Pick<PersonCard, "photo" | "initials" | "accent">, x: number, y: number, size: number) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, size * 0.24);
  ctx.clip();
  photoRect(ctx, card, x, y, size, size);
  ctx.restore();
}

/** Accent tile: the owner's colour with their profile icons in white, or a short greeting without icons. */
function accentTile(ctx: CanvasRenderingContext2D, card: PersonCard, x: number, y: number, w: number, h: number, radius: number, iconSize: number) {
  bentoTile(ctx, x, y, w, h, card.accent, radius, card.style);
  const pad = radius * 1.05;
  const types = [...new Set(card.linkTypes)];
  if (types.length) {
    const gap = iconSize * 0.25;
    const perRow = Math.max(1, Math.floor((w - pad * 2 + gap) / (iconSize + gap)));
    const rows = Math.max(1, Math.floor((h - pad * 2 + gap) / (iconSize + gap)));
    const shown = types.slice(0, perRow * rows);
    const usedRows = Math.ceil(shown.length / perRow);
    const top = y + (h - (usedRows * iconSize + (usedRows - 1) * gap)) / 2;
    const white = { ...palette("light"), tile: "rgba(255,255,255,0.2)", ink: "#ffffff", cutout: card.accent };
    shown.forEach((type, i) => {
      icon(ctx, type, x + pad + (i % perRow) * (iconSize + gap), top + Math.floor(i / perRow) * (iconSize + gap), iconSize, white);
    });
    return;
  }
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  fitLine(ctx, "Let's connect", display(), nameWeight(), iconSize * 0.8, 14, w - pad * 2);
  ctx.fillText("Let's connect", x + pad, y + h - pad);
}

/** Contact tile: email and phone on separate lines, the card's address at the bottom. */
function contactTile(ctx: CanvasRenderingContext2D, card: PersonCard, x: number, y: number, w: number, h: number, radius: number, sizes: { line: number; url: number }) {
  const p = bentoPalette(card.style);
  bentoTile(ctx, x, y, w, h, p.tile, radius, card.style);
  const pad = radius * 1.1;
  const maxW = w - pad * 2;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const lines = card.contact ? card.contact.split(/\s+·\s+/).filter(Boolean) : [];
  let ty = y + pad + sizes.line * 0.85;
  if (lines.length) {
    ctx.fillStyle = p.ink;
    for (const line of lines.slice(0, 2)) {
      const fitted = fitOrClip(ctx, line, sans(), 500, sizes.line, sizes.line * 0.6, maxW);
      ctx.fillText(fitted.text, x + pad, ty);
      ty += sizes.line * 1.45;
    }
  } else {
    label(ctx, "Find me online", x + pad, ty, sizes.url * 0.72, p.faint, "left");
  }
  linkLine(ctx, card, x + pad, y + h - pad, sizes.url, "left", maxW, p.muted);
}

function qrTile(ctx: CanvasRenderingContext2D, card: PersonCard, x: number, y: number, w: number, h: number, radius: number, side: number, labelSize: number) {
  // The code always sits on white, in both styles, for the best scan.
  bentoTile(ctx, x, y, w, h, "#ffffff", radius, card.style);
  const qx = x + (w - side) / 2;
  const qy = y + (h - side - labelSize * 6.4) / 2;
  drawQr(ctx, card.url, qx, qy, side, {
    quiet: 2,
    center: card.photoInQr ? { image: card.photo, initials: card.initials, color: card.accent } : null,
  });
  scanSignoff(ctx, x + w / 2, qy + side + labelSize * 2.4, labelSize, "#6b6b80");
}

const BENTO_PHOTO: Record<PhotoSize, number> = { s: 92, m: 116, l: 140 };
const BENTO_POSTER_PHOTO: Record<PhotoSize, number> = { s: 180, m: 230, l: 280 };

/** Business card as a bento grid: identity, QR, accent and contact tiles on the canvas. */
export function renderPocketBento(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POCKET;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const p = bentoPalette(card.style);
  ctx.fillStyle = p.canvas;
  ctx.fillRect(0, 0, W, H);

  const M = POCKET_SAFE;
  const G = 16;
  const R = 26;
  const qrW = 340;
  const qrX = W - M - qrW;
  qrTile(ctx, card, qrX, M, qrW, H - M * 2, R, 288, 18);

  const leftW = qrX - G - M;
  const bottomH = 150;
  const idH = H - M * 2 - G - bottomH;
  bentoTile(ctx, M, M, leftW, idH, p.tile, R, card.style);

  const pad = 34;
  const textW = leftW - pad * 2;
  let top = M + pad;
  if (card.photoPosition !== "none") {
    const size = BENTO_PHOTO[card.photoSize];
    roundedPhoto(ctx, card, M + pad, top, size);
    top += size + 22;
  }
  const space = M + idH - pad - top;
  const block = layoutText(ctx, card, textW, space, { name: 52, nameMin: 28, headline: 28, roles: 27 });
  const textTop = card.photoPosition === "none" ? M + (idH - block.height) / 2 : top;
  drawText(ctx, block, M + pad, textTop, p, "left");

  const bottomY = M + idH + G;
  const accentW = 214;
  accentTile(ctx, card, M, bottomY, accentW, bottomH, R, 40);
  contactTile(ctx, card, M + accentW + G, bottomY, leftW - accentW - G, bottomH, R, { line: 27, url: 23 });
}

/** A6 desk card as a bento grid. */
export function renderPosterBento(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POSTER;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const p = bentoPalette(card.style);
  ctx.fillStyle = p.canvas;
  ctx.fillRect(0, 0, W, H);

  const M = 48;
  const G = 20;
  const R = 40;
  const fullW = W - M * 2;
  const idH = 680;
  bentoTile(ctx, M, M, fullW, idH, p.tile, R, card.style);
  let top = M + 56;
  if (card.photoPosition !== "none") {
    const size = BENTO_POSTER_PHOTO[card.photoSize];
    roundedPhoto(ctx, card, (W - size) / 2, top, size);
    top += size + 36;
  }
  const space = M + idH - 48 - top;
  const block = layoutText(ctx, card, fullW - 140, space, { name: 78, nameMin: 40, headline: 38, roles: 34 });
  const textTop = card.photoPosition === "none" ? M + (idH - block.height) / 2 : top;
  drawText(ctx, block, W / 2, textTop, p, "center");

  const qrY = M + idH + G;
  const qrH = 680;
  qrTile(ctx, card, M, qrY, fullW, qrH, R, 500, 24);

  const bottomY = qrY + qrH + G;
  const bottomH = H - M - bottomY;
  const accentW = 420;
  accentTile(ctx, card, M, bottomY, accentW, bottomH, R, 64);
  contactTile(ctx, card, M + accentW + G, bottomY, fullW - accentW - G, bottomH, R, { line: 36, url: 31 });
}

// ---------- split & aurora layouts ----------

type Tone = { bg: string; ink: string; text: string; muted: string; faint: string };

function tone(style: CardStyle): Tone {
  return style === "dark"
    ? { bg: "#101018", ink: "#f4f4f7", text: "#c9c9d6", muted: "#9a9aad", faint: "#6f6f84" }
    : { bg: "#ffffff", ink: "#1a1a2e", text: "#3d3d56", muted: "#6b6b80", faint: "#9898a8" };
}

/** Profile icons as plain glyphs (no chips), so the row reads as a line of text, not boxes. */
function glyphRow(ctx: CanvasRenderingContext2D, types: LinkType[], x: number, y: number, size: number, gap: number, maxWidth: number, t: Tone, align: "left" | "center") {
  // icon() draws its glyph at 56% of the chip; a transparent chip leaves just the glyph.
  const plain = { ...palette("light"), tile: "rgba(0,0,0,0)", ink: t.ink, cutout: t.bg };
  iconRow(ctx, types, x, y, size, gap, maxWidth, plain, align);
}

/**
 * Contact line (and the link, if the owner asked for it), bottom-up from `bottom`.
 * The corner carries only contact details (and the link when the owner turns it on).
 * Returns the y above the block.
 */
function footerLines(ctx: CanvasRenderingContext2D, card: PersonCard, x: number, bottom: number, maxW: number, t: Tone, size: number, align: CanvasTextAlign) {
  let baseline = bottom;
  if (linkLine(ctx, card, x, baseline, size, align, maxW, t.muted)) {
    baseline -= size * 1.55;
  }
  if (card.contact) {
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = t.text;
    ctx.fillText(fitOrClip(ctx, card.contact, sans(), 500, size * 1.05, size * 0.66, maxW).text, x, baseline);
    baseline -= size * 1.55;
  }
  return baseline + size * 0.2;
}

function whiteQrCard(ctx: CanvasRenderingContext2D, card: PersonCard, x: number, y: number, side: number, pad: number, shadow: boolean) {
  ctx.save();
  if (shadow) {
    ctx.shadowColor = "rgba(16,16,40,0.18)";
    ctx.shadowBlur = side * 0.12;
    ctx.shadowOffsetY = side * 0.03;
  }
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(x, y, side + pad * 2, side + pad * 2, (side + pad * 2) * 0.09);
  ctx.fill();
  ctx.restore();
  drawQr(ctx, card.url, x + pad, y + pad, side, {
    quiet: 1,
    center: card.photoInQr ? { image: card.photo, initials: card.initials, color: card.accent } : null,
  });
}

function hexAlpha(hex: string, alpha: number) {
  const n = parseInt(hex.replace("#", ""), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function auroraBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, card: PersonCard) {
  const dark = card.style === "dark";
  ctx.fillStyle = dark ? "#0e0e18" : "#f8f7f4";
  ctx.fillRect(0, 0, w, h);
  const glow = (cx: number, cy: number, r: number, color: string, alpha: number) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, hexAlpha(color, alpha));
    g.addColorStop(1, hexAlpha(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };
  const m = Math.max(w, h);
  glow(w * 0.95, -h * 0.1, m * 0.75, card.accent, dark ? 0.55 : 0.32);
  glow(w * 1.05, h * 1.1, m * 0.6, "#a78bfa", dark ? 0.35 : 0.2);
  glow(w * 0.1, h * 1.05, m * 0.45, "#38bdf8", dark ? 0.22 : 0.1);
}

function ringedAvatar(ctx: CanvasRenderingContext2D, card: PersonCard, cx: number, cy: number, r: number, ring: string) {
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(cx, cy, r + r * 0.09, 0, Math.PI * 2);
  ctx.fill();
  avatar(ctx, card, cx, cy, r);
}

const SPLIT_RADIUS: Record<PhotoSize, number> = { s: 42, m: 54, l: 66 };
const SPLIT_POSTER_RADIUS: Record<PhotoSize, number> = { s: 90, m: 115, l: 140 };

/** Business card in two zones: details on the left, one accent panel holding the code on the right. */
export function renderPocketSplit(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POCKET;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = tone(card.style);
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);

  const panelX = 650;
  ctx.fillStyle = card.accent;
  ctx.fillRect(panelX, 0, W - panelX, H);
  const sheen = ctx.createRadialGradient(W, 0, 0, W, 0, 420);
  sheen.addColorStop(0, "rgba(255,255,255,0.22)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(panelX, 0, W - panelX, H);

  const side = 240;
  const pad = 20;
  const qx = panelX + (W - panelX - side - pad * 2) / 2;
  const qy = (H - side - pad * 2) / 2 - 26;
  whiteQrCard(ctx, card, qx, qy, side, pad, false);
  scanSignoff(ctx, panelX + (W - panelX) / 2, qy + side + pad * 2 + 44, 18, "rgba(255,255,255,0.85)");

  const left = POCKET_SAFE + 8;
  const colW = panelX - left - 52;
  const r = SPLIT_RADIUS[card.photoSize];
  const lead = card.photoPosition !== "none" ? { height: r * 2 + 24, draw: (y: number) => avatar(ctx, card, left + r, y + r, r) } : undefined;
  detailsGroup(ctx, card, t, { x: left, top: POCKET_SAFE, bottom: H - POCKET_SAFE, width: colW, align: "left", big: false, iconSize: 52, footSize: 25, center: true, lead });
}

/** Business card on one soft gradient with the code on a floating white card. */
export function renderPocketAurora(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POCKET;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = { ...tone(card.style), bg: card.style === "dark" ? "#0e0e18" : "#f8f7f4" };
  auroraBackdrop(ctx, W, H, card);

  const side = 256;
  const pad = 22;
  const qx = W - side - pad * 2 - 64;
  const qy = (H - side - pad * 2) / 2 - 24;
  whiteQrCard(ctx, card, qx, qy, side, pad, true);
  scanSignoff(ctx, qx + side / 2 + pad, qy + side + pad * 2 + 42, 18, t.muted);

  const left = POCKET_SAFE + 8;
  const colW = qx - left - 56;
  const r = SPLIT_RADIUS[card.photoSize];
  const ring = card.style === "dark" ? "rgba(255,255,255,0.14)" : "#ffffff";
  const lead = card.photoPosition !== "none" ? { height: r * 2 + 28, draw: (y: number) => ringedAvatar(ctx, card, left + r, y + r, r, ring) } : undefined;
  detailsGroup(ctx, card, t, { x: left, top: POCKET_SAFE, bottom: H - POCKET_SAFE, width: colW, align: "left", big: false, iconSize: 52, footSize: 25, center: true, lead });
}

/** Desk card: details on top, the code on a full-width accent band below. */
export function renderPosterSplit(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POSTER;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = tone(card.style);
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);

  const bandY = 960;
  ctx.fillStyle = card.accent;
  ctx.fillRect(0, bandY, W, H - bandY);
  const sheen = ctx.createRadialGradient(W, bandY, 0, W, bandY, 900);
  sheen.addColorStop(0, "rgba(255,255,255,0.2)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, bandY, W, H - bandY);

  const side = 470;
  const pad = 32;
  const qy = bandY + 48;
  whiteQrCard(ctx, card, (W - side - pad * 2) / 2, qy, side, pad, false);
  scanSignoff(ctx, W / 2, qy + side + pad * 2 + 62, 26, "rgba(255,255,255,0.88)");

  let top = 110;
  if (card.photoPosition !== "none") {
    const r = SPLIT_POSTER_RADIUS[card.photoSize];
    avatar(ctx, card, W / 2, top + r, r);
    top += r * 2 + 44;
  }
  const iconsH = card.linkTypes.length ? 80 : 0;
  const footerH = card.contact ? 110 : 60;
  const space = bandY - 70 - footerH - iconsH - top;
  const block = layoutText(ctx, card, W - 200, space, { name: 80, nameMin: 42, headline: 38, roles: 34 });
  drawText(ctx, block, W / 2, top, t as ReturnType<typeof palette>, "center");
  const y = top + block.height + 34;
  if (card.linkTypes.length) {
    glyphRow(ctx, card.linkTypes, W / 2, y, 72, 4, W - 200, t, "center");
  }
  footerLines(ctx, card, W / 2, bandY - 64, W - 200, t, 32, "center");
}

/** Desk card on one soft gradient with a large floating code. */
export function renderPosterAurora(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POSTER;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = { ...tone(card.style), bg: card.style === "dark" ? "#0e0e18" : "#f8f7f4" };
  auroraBackdrop(ctx, W, H, card);

  let top = 120;
  if (card.photoPosition !== "none") {
    const r = SPLIT_POSTER_RADIUS[card.photoSize];
    ringedAvatar(ctx, card, W / 2, top + r, r, card.style === "dark" ? "rgba(255,255,255,0.14)" : "#ffffff");
    top += r * 2 + 50;
  }
  const block = layoutText(ctx, card, W - 200, 300, { name: 80, nameMin: 42, headline: 38, roles: 34 });
  drawText(ctx, block, W / 2, top, t as ReturnType<typeof palette>, "center");
  let y = top + block.height + 40;
  if (card.linkTypes.length) {
    glyphRow(ctx, card.linkTypes, W / 2, y, 72, 4, W - 200, { ...t, bg: card.style === "dark" ? "#141424" : "#f3f1f5" }, "center");
    y += 72 + 30;
  }

  const footerTop = H - 90 - (card.contact ? 52 : 0);
  const pad = 36;
  const side = Math.max(360, Math.min(520, footerTop - 200 - y - pad * 2));
  const qy = y + Math.max(20, (footerTop - 190 - y - side - pad * 2) / 2);
  whiteQrCard(ctx, card, (W - side - pad * 2) / 2, qy, side, pad, true);
  scanSignoff(ctx, W / 2, qy + side + pad * 2 + 60, 24, t.muted);
  footerLines(ctx, card, W / 2, H - 90, W - 200, t, 30, "center");
}

// ---------- mono layout ----------

/** Code with a hairline outline instead of a panel; dark cards keep a white tile for contrast. */
function outlinedQr(ctx: CanvasRenderingContext2D, card: PersonCard, x: number, y: number, side: number, pad: number) {
  const box = side + pad * 2;
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(x, y, box, box, box * 0.06);
  ctx.fill();
  if (card.style === "light") {
    ctx.strokeStyle = "#e3e1dc";
    ctx.lineWidth = Math.max(2, box * 0.006);
    ctx.stroke();
  }
  ctx.restore();
  drawQr(ctx, card.url, x + pad, y + pad, side, {
    quiet: 1,
    center: card.photoInQr ? { image: card.photo, initials: card.initials, color: card.accent } : null,
  });
}

/** Typographic business card: big name, one accent rule, a hairline divider, nothing boxed. */
export function renderPocketMono(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POCKET;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = tone(card.style);
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = card.accent;
  ctx.fillRect(0, 0, W, 12);

  const side = 236;
  const pad = 18;
  const qx = W - side - pad * 2 - 64;
  const qy = (H - side - pad * 2) / 2 - 22;
  outlinedQr(ctx, card, qx, qy, side, pad);
  scanSignoff(ctx, qx + side / 2 + pad, qy + side + pad * 2 + 40, 18, t.muted);

  const divider = qx - 48;
  ctx.fillStyle = card.style === "dark" ? "#2d2d3d" : "#e8e6e3";
  ctx.fillRect(divider, POCKET_SAFE + 16, 2, H - (POCKET_SAFE + 16) * 2);

  const left = POCKET_SAFE + 8;
  const colW = divider - left - 44;
  const r = SPLIT_RADIUS[card.photoSize] * 0.78;
  const lead = card.photoPosition !== "none" ? { height: r * 2 + 22, draw: (y: number) => avatar(ctx, card, left + r, y + r, r) } : undefined;
  detailsGroup(ctx, card, t, { x: left, top: POCKET_SAFE, bottom: H - POCKET_SAFE, width: colW, align: "left", big: false, iconSize: 52, footSize: 25, center: true, lead });
}

/** Typographic desk card. */
export function renderPosterMono(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POSTER;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = tone(card.style);
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = card.accent;
  ctx.fillRect(0, 0, W, 20);

  const left = 110;
  const colW = W - left * 2;
  let top = 130;
  if (card.photoPosition !== "none") {
    const r = SPLIT_POSTER_RADIUS[card.photoSize] * 0.72;
    avatar(ctx, card, left + r, top + r, r);
    top += r * 2 + 48;
  }
  const block = layoutText(ctx, card, colW, 340, { name: 92, nameMin: 44, headline: 38, roles: 34 });
  drawText(ctx, block, left, top, t as ReturnType<typeof palette>, "left");
  let y = top + block.height + 56;
  if (card.linkTypes.length) {
    glyphRow(ctx, card.linkTypes, left - 16, y, 76, 4, colW, t, "left");
    y += 76 + 40;
  }

  const footerTop = H - 100 - (card.contact ? 52 : 0);
  const pad = 30;
  const side = Math.max(340, Math.min(500, footerTop - 190 - y - pad * 2));
  const qy = y + Math.max(10, (footerTop - 180 - y - side - pad * 2) / 2);
  outlinedQr(ctx, card, left, qy, side, pad);
  scanSignoff(ctx, left + side / 2 + pad, qy + side + pad * 2 + 56, 24, t.muted);
  footerLines(ctx, card, left, H - 100, colW, t, 30, "left");
}

// ---------- cover, bold, frame, ticket, spotlight ----------

/** Text on a coloured surface: white ink, with the logo's blocks cut out in the surface colour. */
function onColor(surface: string): Tone {
  return { bg: surface, ink: "#ffffff", text: "rgba(255,255,255,0.88)", muted: "rgba(255,255,255,0.72)", faint: "rgba(255,255,255,0.6)" };
}

/** Mixes a colour toward `other`; used to deepen the accent for gradients. */
function mix(hex: string, other: string, amount: number) {
  const a = parseInt(hex.replace("#", ""), 16);
  const b = parseInt(other.replace("#", ""), 16);
  const ch = (shift: number) => Math.round(((a >> shift) & 255) * (1 - amount) + ((b >> shift) & 255) * amount);
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join("")}`;
}

/** Icons row and footer (contact + logo), stacked up from `bottom`. Returns the y above the stack. */
function footerStack(ctx: CanvasRenderingContext2D, card: PersonCard, t: Tone, x: number, bottom: number, w: number, align: "left" | "center", iconSize: number, footSize: number) {
  const top = footerLines(ctx, card, x, bottom, w, t, footSize, align);
  if (!card.linkTypes.length) {
    return top - footSize * 0.6;
  }
  glyphRow(ctx, card.linkTypes, align === "left" ? x - iconSize * 0.18 : x, top - iconSize - footSize * 0.3, iconSize, 2, w, t, align);
  return top - iconSize - footSize * 0.9;
}

/** Height footerStack (or footerLines alone, when iconSize is 0) will use; mirrors their spacing. */
function footerHeight(card: PersonCard, iconSize: number, footSize: number) {
  const lines = (card.showLink ? 1 : 0) + (card.contact ? 1 : 0);
  const linesH = lines * footSize * 1.55 - footSize * 0.2;
  if (iconSize && card.linkTypes.length) {
    return linesH + iconSize + footSize * 0.9;
  }
  return linesH + (iconSize ? footSize * 0.6 : 0);
}

/**
 * Name, headline, roles, then (icons and) contact, kept together as one group: the footer sits a
 * short gap under the text instead of being pinned to the card's bottom edge, so no hole opens up
 * between them. With `center`, the whole group is centred in the space (used when there's no photo).
 */
function detailsGroup(
  ctx: CanvasRenderingContext2D,
  card: PersonCard,
  t: Tone,
  opts: {
    x: number;
    top: number;
    bottom: number;
    width: number;
    align: "left" | "center";
    big: boolean;
    iconSize: number;
    footSize: number;
    center?: boolean;
    /** Drawn above the text (a photo, a label), moving with the group: `draw` gets its top y. */
    lead?: { height: number; draw: (y: number) => void };
  },
) {
  const { x, top, bottom, width, align, big, iconSize, footSize, lead } = opts;
  const gap = big ? 56 : 30;
  const leadH = lead?.height ?? 0;
  const footH = footerHeight(card, iconSize, footSize);
  const sizes = big ? { name: 80, nameMin: 42, headline: 38, roles: 34 } : { name: 58, nameMin: 30, headline: 28, roles: 27 };
  const block = layoutText(ctx, card, width, bottom - top - leadH - footH - gap, sizes);
  const groupH = leadH + block.height + gap + footH;
  const offset = opts.center ? Math.max(0, (bottom - top - groupH) / 2) : 0;
  lead?.draw(top + offset);
  drawText(ctx, block, x, top + offset + leadH, t as ReturnType<typeof palette>, align);
  const footBottom = Math.min(bottom, top + offset + groupH);
  if (iconSize) {
    footerStack(ctx, card, t, x, footBottom, width, align, iconSize, footSize);
  } else {
    footerLines(ctx, card, x, footBottom, width, t, footSize, align);
  }
}

function textBlock(ctx: CanvasRenderingContext2D, card: PersonCard, t: Tone, x: number, top: number, w: number, maxH: number, big: boolean, align: CanvasTextAlign) {
  const sizes = big ? { name: 80, nameMin: 42, headline: 38, roles: 34 } : { name: 58, nameMin: 30, headline: 28, roles: 27 };
  const block = layoutText(ctx, card, w, maxH, sizes);
  drawText(ctx, block, x, top, t as ReturnType<typeof palette>, align);
  return block.height;
}

function sheen(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cx: number, cy: number, r: number, alpha = 0.2) {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, `rgba(255,255,255,${alpha})`);
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
}

const COVER_RADIUS: Record<PhotoSize, number> = { s: 56, m: 66, l: 76 };

/** Profile-style card: an accent header band, photo overlapping its edge, QR card straddling it. */
export function renderPocketCover(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POCKET;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = tone(card.style);
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);
  const band = 230;
  ctx.fillStyle = card.accent;
  ctx.fillRect(0, 0, W, band);
  sheen(ctx, 0, 0, W, band, W * 0.7, -40, 520);
  if (card.linkTypes.length) {
    glyphRow(ctx, card.linkTypes, POCKET_SAFE + 6, POCKET_SAFE, 46, 2, 520, onColor(card.accent), "left");
  }

  const side = 232;
  const pad = 18;
  const qx = W - side - pad * 2 - 64;
  const qy = 130;
  whiteQrCard(ctx, card, qx, qy, side, pad, true);
  scanSignoff(ctx, qx + side / 2 + pad, qy + side + pad * 2 + 40, 18, t.muted);

  const left = POCKET_SAFE + 8;
  const colW = qx - left - 48;
  let top = band + 34;
  if (card.photoPosition !== "none") {
    const r = COVER_RADIUS[card.photoSize];
    ringedAvatar(ctx, card, left + r, band, r, t.bg);
    top = band + r + 26;
  }
  // Icons sit in the header band here, so the group below carries only text and contact.
  detailsGroup(ctx, card, t, { x: left, top, bottom: H - POCKET_SAFE, width: colW, align: "left", big: false, iconSize: 0, footSize: 25, center: true });
}

export function renderPosterCover(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POSTER;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = tone(card.style);
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);
  const band = 440;
  ctx.fillStyle = card.accent;
  ctx.fillRect(0, 0, W, band);
  sheen(ctx, 0, 0, W, band, W * 0.75, -80, 900);
  let top = band + 70;
  if (card.photoPosition !== "none") {
    const r = SPLIT_POSTER_RADIUS[card.photoSize];
    ringedAvatar(ctx, card, W / 2, band, r, t.bg);
    top = band + r + 50;
  }
  const h = textBlock(ctx, card, t, W / 2, top, W - 200, 300, true, "center");
  let y = top + h + 34;
  if (card.linkTypes.length) {
    glyphRow(ctx, card.linkTypes, W / 2, y, 72, 4, W - 200, t, "center");
    y += 72 + 24;
  }
  const footTop = footerLines(ctx, card, W / 2, H - 80, W - 200, t, 30, "center");
  const pad = 30;
  const side = Math.max(320, Math.min(480, footTop - 170 - y - pad * 2));
  const qy = y + Math.max(10, (footTop - 160 - y - side - pad * 2) / 2);
  whiteQrCard(ctx, card, (W - side - pad * 2) / 2, qy, side, pad, true);
  scanSignoff(ctx, W / 2, qy + side + pad * 2 + 46, 22, t.muted);
}

/** The whole card in the accent colour, deepened with a gradient; white type, white QR card. */
function boldBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, card: PersonCard) {
  const deep = mix(card.accent, card.style === "dark" ? "#05050c" : "#141428", card.style === "dark" ? 0.6 : 0.45);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, card.accent);
  g.addColorStop(1, deep);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  sheen(ctx, 0, 0, w, h, w * 0.15, -h * 0.2, Math.max(w, h) * 0.7, 0.18);
  return deep;
}

export function renderPocketBold(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POCKET;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const deep = boldBackdrop(ctx, W, H, card);
  const t = onColor(mix(card.accent, deep, 0.6));

  const side = 250;
  const pad = 20;
  const qx = W - side - pad * 2 - 64;
  const qy = (H - side - pad * 2) / 2 - 24;
  whiteQrCard(ctx, card, qx, qy, side, pad, true);
  scanSignoff(ctx, qx + side / 2 + pad, qy + side + pad * 2 + 42, 18, t.muted);

  const left = POCKET_SAFE + 8;
  const colW = qx - left - 52;
  const r = SPLIT_RADIUS[card.photoSize];
  const lead = card.photoPosition !== "none" ? { height: r * 2 + 26, draw: (y: number) => ringedAvatar(ctx, card, left + r, y + r, r, "rgba(255,255,255,0.35)") } : undefined;
  detailsGroup(ctx, card, t, { x: left, top: POCKET_SAFE, bottom: H - POCKET_SAFE, width: colW, align: "left", big: false, iconSize: 52, footSize: 25, center: true, lead });
}

export function renderPosterBold(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POSTER;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const deep = boldBackdrop(ctx, W, H, card);
  const t = onColor(mix(card.accent, deep, 0.6));
  let top = 120;
  if (card.photoPosition !== "none") {
    const r = SPLIT_POSTER_RADIUS[card.photoSize];
    ringedAvatar(ctx, card, W / 2, top + r, r, "rgba(255,255,255,0.35)");
    top += r * 2 + 50;
  }
  const h = textBlock(ctx, card, t, W / 2, top, W - 200, 300, true, "center");
  let y = top + h + 40;
  if (card.linkTypes.length) {
    glyphRow(ctx, card.linkTypes, W / 2, y, 72, 4, W - 200, t, "center");
    y += 72 + 30;
  }
  const footTop = footerLines(ctx, card, W / 2, H - 90, W - 200, t, 30, "center");
  const pad = 34;
  const side = Math.max(340, Math.min(500, footTop - 180 - y - pad * 2));
  const qy = y + Math.max(10, (footTop - 170 - y - side - pad * 2) / 2);
  whiteQrCard(ctx, card, (W - side - pad * 2) / 2, qy, side, pad, true);
  scanSignoff(ctx, W / 2, qy + side + pad * 2 + 54, 24, t.muted);
}

/** A clean card inside a fine accent border. */
function frame(ctx: CanvasRenderingContext2D, w: number, h: number, card: PersonCard, inset: number, line: number) {
  const t = tone(card.style);
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = card.accent;
  ctx.lineWidth = line;
  ctx.beginPath();
  ctx.roundRect(inset, inset, w - inset * 2, h - inset * 2, inset * 0.9);
  ctx.stroke();
  return t;
}

export function renderPocketFrame(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POCKET;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = frame(ctx, W, H, card, POCKET_SAFE, 4);

  const side = 232;
  const pad = 16;
  const qx = W - side - pad * 2 - POCKET_SAFE - 46;
  const qy = (H - side - pad * 2) / 2 - 22;
  outlinedQr(ctx, card, qx, qy, side, pad);
  scanSignoff(ctx, qx + side / 2 + pad, qy + side + pad * 2 + 40, 18, t.muted);

  const left = POCKET_SAFE + 46;
  const colW = qx - left - 50;
  const r = SPLIT_RADIUS[card.photoSize] * 0.85;
  const lead = card.photoPosition !== "none" ? { height: r * 2 + 22, draw: (y: number) => avatar(ctx, card, left + r, y + r, r) } : undefined;
  detailsGroup(ctx, card, t, { x: left, top: POCKET_SAFE + 36, bottom: H - POCKET_SAFE - 36, width: colW, align: "left", big: false, iconSize: 52, footSize: 25, center: true, lead });
}

export function renderPosterFrame(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POSTER;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = frame(ctx, W, H, card, 44, 7);
  let top = 150;
  if (card.photoPosition !== "none") {
    const r = SPLIT_POSTER_RADIUS[card.photoSize] * 0.9;
    avatar(ctx, card, W / 2, top + r, r);
    top += r * 2 + 46;
  }
  const h = textBlock(ctx, card, t, W / 2, top, W - 260, 300, true, "center");
  let y = top + h + 36;
  if (card.linkTypes.length) {
    glyphRow(ctx, card.linkTypes, W / 2, y, 72, 4, W - 260, t, "center");
    y += 72 + 26;
  }
  const footTop = footerLines(ctx, card, W / 2, H - 120, W - 260, t, 30, "center");
  const pad = 26;
  const side = Math.max(320, Math.min(480, footTop - 180 - y - pad * 2));
  const qy = y + Math.max(10, (footTop - 170 - y - side - pad * 2) / 2);
  outlinedQr(ctx, card, (W - side - pad * 2) / 2, qy, side, pad);
  scanSignoff(ctx, W / 2, qy + side + pad * 2 + 50, 22, t.muted);
}

/** Perforation between the main part and the stub, with a notch at each end. */
function perforation(ctx: CanvasRenderingContext2D, card: PersonCard, x1: number, y1: number, x2: number, y2: number, notch: number) {
  const hole = card.style === "dark" ? "#05050b" : "#e9e7e2";
  ctx.save();
  ctx.strokeStyle = card.style === "dark" ? "#3a3a4d" : "#cfccc5";
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = hole;
  for (const [cx, cy] of [
    [x1, y1],
    [x2, y2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, notch, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function renderPocketTicket(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POCKET;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = tone(card.style);
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);
  const stubX = 680;
  ctx.fillStyle = hexAlpha(card.accent, card.style === "dark" ? 0.22 : 0.1);
  ctx.fillRect(stubX, 0, W - stubX, H);
  perforation(ctx, card, stubX, 0, stubX, H, 26);

  const side = 220;
  const pad = 14;
  const qx = stubX + (W - stubX - side - pad * 2) / 2;
  const qy = (H - side - pad * 2) / 2 - 24;
  whiteQrCard(ctx, card, qx, qy, side, pad, false);
  scanSignoff(ctx, stubX + (W - stubX) / 2, qy + side + pad * 2 + 40, 18, card.accent);

  const left = POCKET_SAFE + 8;
  const colW = stubX - left - 56;
  const r = SPLIT_RADIUS[card.photoSize] * 0.8;
  const photo = card.photoPosition !== "none";
  const lead = {
    height: 40 + (photo ? r * 2 + 20 : 0),
    draw: (y: number) => {
      label(ctx, "Hello, I'm", left, y + 16, 16, card.accent, "left");
      if (photo) {
        avatar(ctx, card, left + r, y + 40 + r, r);
      }
    },
  };
  detailsGroup(ctx, card, t, { x: left, top: POCKET_SAFE, bottom: H - POCKET_SAFE, width: colW, align: "left", big: false, iconSize: 52, footSize: 25, center: true, lead });
}

export function renderPosterTicket(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POSTER;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = tone(card.style);
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);
  const stubY = 1060;
  ctx.fillStyle = hexAlpha(card.accent, card.style === "dark" ? 0.22 : 0.1);
  ctx.fillRect(0, stubY, W, H - stubY);
  perforation(ctx, card, 0, stubY, W, stubY, 44);

  label(ctx, "Hello, I'm", W / 2, 150, 28, card.accent, "center");
  let top = 200;
  if (card.photoPosition !== "none") {
    const r = SPLIT_POSTER_RADIUS[card.photoSize] * 0.9;
    avatar(ctx, card, W / 2, top + r, r);
    top += r * 2 + 44;
  }
  // Everything about the person sits above the perforation; the stub holds only the code.
  const bottomOfText = footerStack(ctx, card, t, W / 2, stubY - 70, W - 200, "center", 72, 28);
  textBlock(ctx, card, t, W / 2, top, W - 200, bottomOfText - top - 10, true, "center");

  const pad = 30;
  const side = 440;
  const box = side + pad * 2;
  const qy = stubY + (H - stubY - box - 150) / 2;
  whiteQrCard(ctx, card, (W - box) / 2, qy, side, pad, false);
  scanSignoff(ctx, W / 2, qy + box + 50, 24, card.accent);
}

/** Photo-forward: a full-height portrait down the left, details and a compact code beside it. */
export function renderPocketSpotlight(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POCKET;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = tone(card.style);
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);
  const panelW = card.photoPosition === "none" ? 0 : { s: 300, m: 340, l: 380 }[card.photoSize];
  if (panelW) {
    photoRect(ctx, card, 0, 0, panelW, H);
    ctx.fillStyle = card.accent;
    ctx.fillRect(panelW, 0, 8, H);
  }

  const left = panelW ? panelW + 56 : POCKET_SAFE + 8;
  const right = W - POCKET_SAFE;
  const side = 170;
  const pad = 12;
  const box = side + pad * 2;
  const qx = right - box;
  const qy = H - POCKET_SAFE - box - 50;
  outlinedQr(ctx, card, qx, qy, side, pad);
  scanSignoff(ctx, qx + box / 2, qy + box + 28, 15, t.muted);

  const footW = qx - left - 30;
  const bottomOfFoot = footerStack(ctx, card, t, left, H - POCKET_SAFE, footW, "left", 48, 23);
  textBlock(ctx, card, t, left, POCKET_SAFE + 10, right - left, Math.min(qy, bottomOfFoot) - POCKET_SAFE - 30, false, "left");
}

export function renderPosterSpotlight(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POSTER;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = tone(card.style);
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);
  const photoH = card.photoPosition === "none" ? 0 : { s: 640, m: 720, l: 800 }[card.photoSize];
  if (photoH) {
    photoRect(ctx, card, 0, 0, W, photoH);
    ctx.fillStyle = card.accent;
    ctx.fillRect(0, photoH, W, 14);
  } else {
    ctx.fillStyle = card.accent;
    ctx.fillRect(0, 0, W, 20);
  }
  const left = 100;
  const top = photoH + 80;
  const pad = 22;
  const side = 290;
  const box = side + pad * 2;
  const qy = H - 90 - box - 100;
  outlinedQr(ctx, card, W - 100 - box, qy, side, pad);
  scanSignoff(ctx, W - 100 - box / 2, qy + box + 44, 20, t.muted);
  const footW = W - 100 - box - left - 40;
  const bottomOfFoot = footerStack(ctx, card, t, left, H - 90, footW, "left", 64, 28);
  textBlock(ctx, card, t, left, top, W - 200, Math.min(qy, bottomOfFoot) - top - 30, true, "left");
}

// ---------- back side ----------

/** Serif used for the back's monogram; the QR page sets it to its Playfair Display face. */
let serifFamily = "Georgia, 'Times New Roman', serif";

export function setCardSerif(family: string) {
  serifFamily = family;
}

const serif = () => serifFamily;

/** Gold foil: a metallic sweep across the given box, dark to bright and back. */
function foil(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, "#8a6a2c");
  g.addColorStop(0.22, "#d9bd78");
  g.addColorStop(0.42, "#f6e6b4");
  g.addColorStop(0.58, "#b8913f");
  g.addColorStop(0.8, "#ecd391");
  g.addColorStop(1, "#7e5f25");
  return g;
}

/** A small gold diamond, centred on (cx, cy). */
function diamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
  ctx.fill();
}


export type BackStyle = "foil" | "signature" | "minimal" | "seal" | "outline" | "pattern" | "helloqr";

export const BACK_STYLES: { id: BackStyle; name: string }[] = [
  { id: "foil", name: "Gold foil" },
  { id: "signature", name: "Signature" },
  { id: "minimal", name: "Minimal" },
  { id: "seal", name: "Seal" },
  { id: "outline", name: "Outline" },
  { id: "pattern", name: "Pattern" },
  { id: "helloqr", name: "HelloQR" },
];

/**
 * Faint oversized initials drawn off-screen and scaled into place, centred on `cx` with the baseline
 * at `baseline`. Kept narrower than a tall card, or the letter tops line up into a band across it.
 */
function watermark(ctx: CanvasRenderingContext2D, text: string, size: number, cx: number, baseline: number, fill: string) {
  const drawSize = Math.min(size, 1000 / ctx.getTransform().a) * ctx.getTransform().a;
  const k = size / drawSize;
  const off = document.createElement("canvas");
  const octx = off.getContext("2d")!;
  octx.font = `700 ${drawSize}px ${serif()}`;
  off.width = Math.ceil(octx.measureText(text).width + drawSize * 0.2);
  off.height = Math.ceil(drawSize * 1.2);
  octx.font = `700 ${drawSize}px ${serif()}`;
  octx.textAlign = "center";
  octx.fillStyle = fill;
  octx.fillText(text, off.width / 2, drawSize * 0.95);
  ctx.drawImage(off, cx - (off.width * k) / 2, baseline - drawSize * 0.95 * k, off.width * k, off.height * k);
}

/** The name in widely spaced capitals, shrunk to fit `maxW`, centred on `cx`. Returns the size used. */
function spacedName(ctx: CanvasRenderingContext2D, name: string, cx: number, baseline: number, size: number, maxW: number, color: string) {
  // Spacing is set first so the fit measures the name as it is drawn.
  setSpacing(ctx, size * 0.34);
  const fitted = fitOrClip(ctx, name.toUpperCase(), sans(), 500, size, size * 0.7, maxW);
  ctx.font = `500 ${fitted.size}px ${sans()}`;
  ctx.textAlign = "center";
  ctx.fillStyle = color;
  ctx.fillText(fitted.text, cx + size * 0.17, baseline);
  setSpacing(ctx, 0);
  return fitted.size;
}

/** The headline in serif italics, centred; nothing when there is none. */
function italicLine(ctx: CanvasRenderingContext2D, text: string, cx: number, baseline: number, size: number, maxW: number, color: string) {
  if (!text.trim()) {
    return;
  }
  const tag = fitOrClip(ctx, text.trim(), serif(), 400, size, size * 0.75, maxW);
  ctx.font = `italic 400 ${tag.size}px ${serif()}`;
  ctx.textAlign = "center";
  ctx.fillStyle = color;
  ctx.fillText(tag.text, cx, baseline);
}

function pinstripes(ctx: CanvasRenderingContext2D, W: number, H: number, color: string, step: number) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let x = -H; x < W; x += step) {
    ctx.moveTo(x, H);
    ctx.lineTo(x + H, 0);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Foil-stamped premium card: a deep background tinted with the accent, a soft vignette and fine
 * pinstripes, a double gold frame with corner diamonds, a gold serif monogram over faint oversized
 * initials, a diamond divider, the name in spaced capitals and the headline in serif italics.
 */
function backFoil(ctx: CanvasRenderingContext2D, card: PersonCard, W: number, H: number) {
  const m = Math.min(W, H);
  const portrait = H > W;
  ctx.fillStyle = mix(card.accent, "#05050a", 0.78);
  ctx.fillRect(0, 0, W, H);
  const lit = ctx.createRadialGradient(W * 0.42, H * 0.38, 0, W * 0.42, H * 0.38, Math.max(W, H) * 0.75);
  lit.addColorStop(0, hexAlpha(mix(card.accent, "#ffffff", 0.15), 0.3));
  lit.addColorStop(1, hexAlpha(card.accent, 0));
  ctx.fillStyle = lit;
  ctx.fillRect(0, 0, W, H);
  const vignette = ctx.createRadialGradient(W / 2, H / 2, m * 0.35, W / 2, H / 2, Math.max(W, H) * 0.78);
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(1, "rgba(0,0,0,0.5)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);
  pinstripes(ctx, W, H, "rgba(255,255,255,0.028)", m * 0.014);

  const initials = card.initials || "?";
  watermark(ctx, initials, m * (portrait ? 0.62 : 1.2), W * (portrait ? 0.56 : 0.62), H * (portrait ? 0.95 : 0.98), "rgba(233,207,138,0.055)");

  const inset = Math.max(m * 0.055, POCKET_SAFE);
  const gap = m * 0.018;
  ctx.strokeStyle = foil(ctx, 0, 0, W, H);
  ctx.lineWidth = Math.max(2, m * 0.0045);
  ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  ctx.lineWidth = Math.max(1, m * 0.002);
  ctx.globalAlpha = 0.7;
  ctx.strokeRect(inset + gap, inset + gap, W - (inset + gap) * 2, H - (inset + gap) * 2);
  ctx.globalAlpha = 1;
  ctx.fillStyle = foil(ctx, 0, 0, W, H);
  for (const [cx, cy] of [
    [inset, inset],
    [W - inset, inset],
    [inset, H - inset],
    [W - inset, H - inset],
  ]) {
    diamond(ctx, cx, cy, m * 0.014);
  }

  const monoSize = m * 0.36;
  ctx.textAlign = "center";
  ctx.font = `700 ${monoSize}px ${serif()}`;
  setSpacing(ctx, monoSize * 0.04);
  const mono = ctx.measureText(initials);
  const monoH = mono.actualBoundingBoxAscent + mono.actualBoundingBoxDescent;
  const nameSize = m * 0.046;
  const tagSize = m * 0.04;
  const dividerGap = m * 0.075;
  const blockH = monoH + dividerGap * 2 + nameSize + (card.headline.trim() ? tagSize * 2.1 : 0);
  const top = (H - blockH) / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = m * 0.02;
  ctx.shadowOffsetY = m * 0.006;
  ctx.fillStyle = foil(ctx, W / 2 - mono.width / 2, top, W / 2 + mono.width / 2, top + monoH);
  ctx.fillText(initials, W / 2 + monoSize * 0.02, top + mono.actualBoundingBoxAscent);
  ctx.restore();
  setSpacing(ctx, 0);

  const divY = top + monoH + dividerGap;
  const half = m * 0.13;
  ctx.fillStyle = foil(ctx, W / 2 - half, divY, W / 2 + half, divY);
  const hair = Math.max(1.5, m * 0.0028);
  ctx.fillRect(W / 2 - half, divY - hair / 2, half - m * 0.03, hair);
  ctx.fillRect(W / 2 + m * 0.03, divY - hair / 2, half - m * 0.03, hair);
  diamond(ctx, W / 2, divY, m * 0.011);

  const maxW = W - (inset + gap) * 2 - m * 0.12;
  const nameBase = divY + dividerGap + nameSize * 0.75;
  spacedName(ctx, card.name, W / 2, nameBase, nameSize, maxW, "#ead8a6");
  italicLine(ctx, card.headline, W / 2, nameBase + tagSize * 1.9, tagSize, maxW, "rgba(234,216,166,0.72)");
}

/** Clean and bright: an accent gradient, a white sans monogram, a thin rule and the name. */
function backMinimal(ctx: CanvasRenderingContext2D, card: PersonCard, W: number, H: number) {
  const m = Math.min(W, H);
  const portrait = H > W;
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, card.accent);
  g.addColorStop(1, mix(card.accent, "#0b0b14", 0.5));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  sheen(ctx, 0, 0, W, H, W * 0.15, 0, m * 0.9, 0.16);
  const initials = card.initials || "?";
  watermark(ctx, initials, m * (portrait ? 0.62 : 1.1), W * (portrait ? 0.56 : 0.6), H * (portrait ? 0.95 : 1.02), "rgba(255,255,255,0.06)");

  const inset = Math.max(m * 0.06, POCKET_SAFE);
  ctx.strokeStyle = "rgba(255,255,255,0.38)";
  ctx.lineWidth = Math.max(2, m * 0.004);
  ctx.beginPath();
  ctx.roundRect(inset, inset, W - inset * 2, H - inset * 2, m * 0.04);
  ctx.stroke();

  const monoSize = m * 0.3;
  ctx.textAlign = "center";
  ctx.font = `${nameWeight()} ${monoSize}px ${display()}`;
  setSpacing(ctx, monoSize * 0.06);
  const monoH = ctx.measureText(initials).actualBoundingBoxAscent;
  const nameSize = m * 0.05;
  const ruleGap = m * 0.07;
  const top = (H - (monoH + ruleGap * 2 + nameSize)) / 2;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(initials, W / 2 + monoSize * 0.03, top + monoH);
  setSpacing(ctx, 0);
  const ruleY = top + monoH + ruleGap;
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.fillRect(W / 2 - m * 0.06, ruleY - 1, m * 0.12, Math.max(2, m * 0.004));
  spacedName(ctx, card.name, W / 2, ruleY + ruleGap + nameSize * 0.8, nameSize, W - inset * 4, "rgba(255,255,255,0.92)");
}

/** Letterpress on ivory: an accent seal with the name set round its ring and the monogram inside. */
function backSeal(ctx: CanvasRenderingContext2D, card: PersonCard, W: number, H: number) {
  const m = Math.min(W, H);
  const ink = mix(card.accent, "#0b0b14", 0.25);
  ctx.fillStyle = "#f7f2e8";
  ctx.fillRect(0, 0, W, H);
  const warm = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.7);
  warm.addColorStop(0, "rgba(255,255,255,0.7)");
  warm.addColorStop(1, "rgba(214,200,170,0.35)");
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, W, H);
  pinstripes(ctx, W, H, "rgba(90,70,30,0.035)", m * 0.012);

  // Thin accent border close to the edge.
  const inset = Math.max(m * 0.045, POCKET_SAFE);
  ctx.strokeStyle = hexAlpha(ink, 0.55);
  ctx.lineWidth = Math.max(1.5, m * 0.0025);
  ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);

  const cx = W / 2;
  const headline = card.headline.trim();
  const cy = H / 2 - (H > W ? m * 0.08 : headline ? m * 0.09 : m * 0.04);
  const R = m * 0.3;
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(3, m * 0.007);
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = Math.max(1.5, m * 0.0025);
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.78, 0, Math.PI * 2);
  ctx.stroke();

  // The name round the top of the band between the rings, with a diamond at the bottom.
  const band = (R + R * 0.78) / 2;
  const textSize = m * 0.042;
  ctx.font = `600 ${textSize}px ${sans()}`;
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const label = card.name.toUpperCase();
  const tracking = textSize * 0.32;
  const widths = [...label].map((ch) => ctx.measureText(ch).width + tracking);
  const total = widths.reduce((a, b) => a + b, 0) - tracking;
  const maxArc = Math.PI * 1.35;
  const scale = Math.min(1, (maxArc * band) / total);
  if (scale < 1) {
    ctx.font = `600 ${textSize * scale}px ${sans()}`;
  }
  let angle = -Math.PI / 2 - (total * scale) / band / 2;
  [...label].forEach((ch, i) => {
    const w = widths[i] * scale;
    ctx.save();
    ctx.translate(cx + Math.cos(angle + w / band / 2) * band, cy + Math.sin(angle + w / band / 2) * band);
    ctx.rotate(angle + w / band / 2 + Math.PI / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    angle += w / band;
  });
  diamond(ctx, cx, cy + band, m * 0.012);
  diamond(ctx, cx - band * Math.sin(0.35), cy + band * Math.cos(0.35), m * 0.007);
  diamond(ctx, cx + band * Math.sin(0.35), cy + band * Math.cos(0.35), m * 0.007);
  ctx.textBaseline = "alphabetic";

  const initials = card.initials || "?";
  const monoSize = R * 0.82;
  ctx.font = `700 ${monoSize}px ${serif()}`;
  const mono = ctx.measureText(initials);
  ctx.fillStyle = ink;
  ctx.fillText(initials, cx, cy + (mono.actualBoundingBoxAscent - mono.actualBoundingBoxDescent) / 2);

  italicLine(ctx, headline, cx, cy + R + m * 0.085, m * 0.042, W - inset * 4, hexAlpha(card.accent, 0.85));
}

/** Bold and modern: near-black with huge outlined initials in the accent, the name set small below. */
function backOutline(ctx: CanvasRenderingContext2D, card: PersonCard, W: number, H: number) {
  const m = Math.min(W, H);
  ctx.fillStyle = "#0b0b10";
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.max(W, H) * 0.6);
  glow.addColorStop(0, hexAlpha(card.accent, 0.28));
  glow.addColorStop(1, hexAlpha(card.accent, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const initials = card.initials || "?";
  let size = m * 0.62;
  ctx.font = `${nameWeight()} ${size}px ${display()}`;
  const fitW = W * 0.82;
  const measured = ctx.measureText(initials).width;
  if (measured > fitW) {
    size *= fitW / measured;
    ctx.font = `${nameWeight()} ${size}px ${display()}`;
  }
  const metrics = ctx.measureText(initials);
  const nameSize = m * 0.044;
  const headline = card.headline.trim();
  const capH = metrics.actualBoundingBoxAscent;
  const gapBelow = m * 0.09;
  const blockH = capH + gapBelow + nameSize + (headline ? nameSize * 1.9 : 0);
  // Raised a little so the HelloQR stamp at the foot has room.
  const top = (H - blockH) / 2 - m * 0.05;
  ctx.textAlign = "center";
  // Lifted toward white so even a dark accent (slate, cocoa) stands out on near-black.
  const line = mix(card.accent, "#ffffff", 0.35);
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(2.5, m * 0.006);
  ctx.lineJoin = "round";
  ctx.strokeText(initials, W / 2, top + capH);
  // A second, offset outline gives the letters depth.
  ctx.strokeStyle = hexAlpha(line, 0.3);
  ctx.strokeText(initials, W / 2 + m * 0.012, top + capH + m * 0.012);

  const nameBase = top + capH + gapBelow + nameSize * 0.8;
  spacedName(ctx, card.name, W / 2, nameBase, nameSize, W * 0.84, "#f4f4f7");
  if (headline) {
    const fitted = fitOrClip(ctx, headline, sans(), 400, nameSize * 0.85, nameSize * 0.65, W * 0.8);
    ctx.font = `400 ${fitted.size}px ${sans()}`;
    ctx.fillStyle = "rgba(244,244,247,0.6)";
    ctx.fillText(fitted.text, W / 2, nameBase + nameSize * 1.9);
  }
}

/** The accent covered in a tilted pattern of the initials, with a white label in the middle. */
function backPattern(ctx: CanvasRenderingContext2D, card: PersonCard, W: number, H: number) {
  const m = Math.min(W, H);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, mix(card.accent, "#ffffff", 0.06));
  g.addColorStop(1, mix(card.accent, "#0b0b14", 0.35));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const initials = card.initials || "?";
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-Math.PI / 9);
  const cell = m * 0.16;
  ctx.font = `700 ${cell * 0.42}px ${serif()}`;
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const span = Math.max(W, H) * 0.9;
  for (let y = -span, row = 0; y <= span; y += cell * 0.62, row++) {
    for (let x = -span + (row % 2 ? cell / 2 : 0); x <= span; x += cell) {
      ctx.fillText(initials, x, y);
    }
  }
  ctx.restore();
  ctx.textBaseline = "alphabetic";

  const headline = card.headline.trim();
  const lw = H > W ? W * 0.8 : Math.min(W * 0.62, m * 1.05);
  const lh = m * (headline ? 0.62 : 0.54);
  const lx = (W - lw) / 2;
  const ly = (H - lh) / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.25)";
  ctx.shadowBlur = m * 0.05;
  ctx.shadowOffsetY = m * 0.012;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(lx, ly, lw, lh, m * 0.035);
  ctx.fill();
  ctx.restore();

  const monoSize = lh * 0.42;
  ctx.font = `700 ${monoSize}px ${serif()}`;
  ctx.textAlign = "center";
  ctx.fillStyle = card.accent;
  const monoBase = ly + lh * 0.5;
  ctx.fillText(initials, W / 2, monoBase);
  ctx.fillRect(W / 2 - m * 0.04, monoBase + lh * 0.07, m * 0.08, Math.max(2, m * 0.004));
  const nameBase = monoBase + lh * 0.2;
  spacedName(ctx, card.name, W / 2, nameBase, m * 0.04, lw * 0.86, "#1a1a2e");
  if (headline) {
    italicLine(ctx, headline, W / 2, nameBase + m * 0.07, m * 0.034, lw * 0.86, "#6b6b80");
  }
}

/** Handwritten script for the Signature back; the QR page sets it to its signature face. */
let scriptFamily = "'Brush Script MT', cursive";

export function setCardScript(family: string) {
  scriptFamily = family;
}

const script = () => scriptFamily;

/**
 * The name as a gold signature across large, faint serif initials, on dark textured stock: the look
 * of a signed, embossed card. Nothing else on it.
 */
function backSignature(ctx: CanvasRenderingContext2D, card: PersonCard, W: number, H: number) {
  const m = Math.min(W, H);
  ctx.fillStyle = mix(card.accent, "#06080d", 0.86);
  ctx.fillRect(0, 0, W, H);
  const lit = ctx.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.max(W, H) * 0.7);
  lit.addColorStop(0, hexAlpha(mix(card.accent, "#ffffff", 0.25), 0.12));
  lit.addColorStop(1, hexAlpha(card.accent, 0));
  ctx.fillStyle = lit;
  ctx.fillRect(0, 0, W, H);
  const vignette = ctx.createRadialGradient(W / 2, H / 2, m * 0.35, W / 2, H / 2, Math.max(W, H) * 0.8);
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(1, "rgba(0,0,0,0.5)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);
  // A fine linen weave: pinstripes both ways.
  pinstripes(ctx, W, H, "rgba(255,255,255,0.018)", m * 0.011);
  ctx.save();
  ctx.translate(W, 0);
  ctx.scale(-1, 1);
  pinstripes(ctx, W, H, "rgba(255,255,255,0.014)", m * 0.011);
  ctx.restore();

  // Initials in a high-contrast serif, soft grey, filling the middle.
  const initials = card.initials || "?";
  let size = m * 0.62;
  ctx.font = `600 ${size}px ${serif()}`;
  const fitW = W * 0.62;
  const wide = ctx.measureText(initials).width;
  if (wide > fitW) {
    size *= fitW / wide;
    ctx.font = `600 ${size}px ${serif()}`;
  }
  const mono = ctx.measureText(initials);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(205,212,224,0.2)";
  ctx.fillText(initials, W / 2, H / 2 + (mono.actualBoundingBoxAscent - mono.actualBoundingBoxDescent) / 2);

  // The signature, tilted up a little, in soft gold, sized to sweep across the initials.
  ctx.save();
  ctx.translate(W / 2, H / 2 - m * 0.02);
  ctx.rotate(-0.07);
  let sig = m * 0.4;
  ctx.font = `400 ${sig}px ${script()}`;
  const maxW = H > W ? W * 0.86 : W * 0.78;
  const sigW = ctx.measureText(card.name).width;
  if (sigW > maxW) {
    sig *= maxW / sigW;
    ctx.font = `400 ${sig}px ${script()}`;
  }
  const s = ctx.measureText(card.name);
  const g = ctx.createLinearGradient(-s.width / 2, -sig / 2, s.width / 2, sig / 2);
  g.addColorStop(0, "#c9a45c");
  g.addColorStop(0.45, "#f0d494");
  g.addColorStop(1, "#cfa760");
  ctx.fillStyle = g;
  ctx.shadowColor = "rgba(0,0,0,0.4)";
  ctx.shadowBlur = m * 0.012;
  ctx.shadowOffsetY = m * 0.004;
  ctx.fillText(card.name, 0, (s.actualBoundingBoxAscent - s.actualBoundingBoxDescent) / 2);
  ctx.restore();
}

/** The HelloQR mark (components/Logo.tsx), drawn in `ink` with its blocks cut out in `cut`. */
function logoMark(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, ink: string, cut: string) {
  const u = s / 28;
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.roundRect(x, y, s, s, 7 * u);
  ctx.fill();
  ctx.fillStyle = cut;
  for (const [bx, by, bs, br] of [
    [7, 7, 5.5, 1.2],
    [15.5, 7, 5.5, 1.2],
    [7, 15.5, 5.5, 1.2],
    [15.5, 15.5, 2.5, 0.6],
    [18.5, 18.5, 2.5, 0.6],
  ]) {
    ctx.beginPath();
    ctx.roundRect(x + bx * u, y + by * u, bs * u, bs * u, br * u);
    ctx.fill();
  }
}

/** The mark drawn off-screen with its blocks punched out, so whatever is behind it shows through. */
function cutMark(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, ink: string) {
  // Drawn at the target's real resolution, so the mark stays crisp in a high-resolution download.
  const k = ctx.getTransform().a;
  const px = s * k;
  const off = document.createElement("canvas");
  off.width = off.height = Math.ceil(px);
  const octx = off.getContext("2d")!;
  logoMark(octx, 0, 0, px, ink, "#000");
  octx.globalCompositeOperation = "destination-out";
  logoMark(octx, 0, 0, px, "rgba(0,0,0,0)", "#000");
  ctx.drawImage(off, x, y, s, s);
}

/**
 * A small "HelloQR" mark and wordmark, centred at the foot of every back except the HelloQR one,
 * inside the safe margin. White on the dark and coloured backs, ink on the Seal's ivory.
 */
function brandStamp(ctx: CanvasRenderingContext2D, W: number, H: number, ink: string) {
  const m = Math.min(W, H);
  const size = m * 0.034;
  const mark = size * 1.15;
  const gap = size * 0.4;
  const baseline = H > W ? H - m * 0.1 : H - POCKET_SAFE - size * 0.9;
  ctx.save();
  ctx.globalAlpha = 0.8;
  ctx.font = `800 ${size}px ${brandFont()}`;
  setSpacing(ctx, -size * 0.02);
  const w = ctx.measureText("HelloQR").width;
  const left = (W - (mark + gap + w)) / 2;
  cutMark(ctx, left, baseline - mark * 0.86, mark, ink);
  ctx.fillStyle = ink;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("HelloQR", left + mark + gap, baseline);
  setSpacing(ctx, 0);
  ctx.restore();
}

/** HelloQR's own wordmark font, whatever font the card uses. */
const brandFont = () => cssVar("--font-jakarta", "sans-serif");

/**
 * HelloQR-branded back: the logo mark and "HelloQR" wordmark in white on the card's accent colour,
 * the tagline under them. Light style uses the accent as it is; dark style a deeper shade of it.
 */
function backHelloQR(ctx: CanvasRenderingContext2D, card: PersonCard, W: number, H: number) {
  const m = Math.min(W, H);
  const dark = card.style === "dark";
  const ink = "#ffffff";
  const from = dark ? mix(card.accent, "#07070d", 0.45) : card.accent;
  const to = mix(card.accent, "#07070d", dark ? 0.75 : 0.45);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, from);
  g.addColorStop(1, to);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  sheen(ctx, 0, 0, W, H, W * 0.2, 0, Math.max(W, H) * 0.8, 0.16);

  // Lockup: mark + wordmark, centred together.
  // Sized from the card's short side, then shrunk if the lockup would be wider than 72% of the card.
  let mark = m * 0.24;
  ctx.font = `800 ${mark * 0.82}px ${brandFont()}`;
  setSpacing(ctx, -mark * 0.82 * 0.02);
  const fit = (W * 0.72) / (mark * 1.3 + ctx.measureText("HelloQR").width);
  if (fit < 1) {
    mark *= fit;
  }
  const gap = mark * 0.3;
  const wordSize = mark * 0.82;
  ctx.font = `800 ${wordSize}px ${brandFont()}`;
  setSpacing(ctx, -wordSize * 0.02);
  const word = ctx.measureText("HelloQR");
  const total = mark + gap + word.width;
  const tagSize = m * 0.05;
  const blockH = mark + m * 0.1 + tagSize;
  const top = (H - blockH) / 2;
  const left = (W - total) / 2;
  cutMark(ctx, left, top, mark, ink);
  ctx.fillStyle = ink;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("HelloQR", left + mark + gap, top + mark / 2 + (word.actualBoundingBoxAscent - word.actualBoundingBoxDescent) / 2);
  setSpacing(ctx, 0);

  ctx.textAlign = "center";
  const tagBase = top + mark + m * 0.1 + tagSize * 0.75;
  ctx.font = `500 ${tagSize}px ${sans()}`;
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillText("Your digital business card", W / 2, tagBase);
}

const BACKS: Record<BackStyle, (ctx: CanvasRenderingContext2D, card: PersonCard, W: number, H: number) => void> = {
  foil: backFoil,
  signature: backSignature,
  minimal: backMinimal,
  seal: backSeal,
  outline: backOutline,
  pattern: backPattern,
  helloqr: backHelloQR,
};

function renderBack(canvas: HTMLCanvasElement, card: PersonCard, W: number, H: number, style: BackStyle) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.textBaseline = "alphabetic";
  (BACKS[style] ?? backFoil)(ctx, card, W, H);
  if (style !== "helloqr") {
    brandStamp(ctx, W, H, style === "seal" ? mix(card.accent, "#0b0b14", 0.25) : "#ffffff");
  }
}

export function renderPocketBack(canvas: HTMLCanvasElement, card: PersonCard, style: BackStyle = "foil") {
  renderBack(canvas, card, POCKET.width, POCKET.height, style);
}

export function renderPosterBack(canvas: HTMLCanvasElement, card: PersonCard, style: BackStyle = "foil") {
  renderBack(canvas, card, POSTER.width, POSTER.height, style);
}

// ---------- luxe front ----------

interface LuxeTone extends Tone {
  /** Hairlines, the title and the scan label: gold on dark stock, the accent on ivory. */
  line: string | CanvasGradient;
  title: string;
  /** Tile behind the code; null prints it straight onto the card. */
  qrTile: string | null;
}

/** Dark style is charcoal stock with gold; light style is ivory stock with the owner's accent. */
function luxeTone(ctx: CanvasRenderingContext2D, card: PersonCard, W: number, H: number): LuxeTone {
  if (card.style === "dark") {
    return {
      bg: mix(card.accent, "#07070b", 0.84),
      ink: "#f3ead7",
      text: "rgba(243,234,215,0.82)",
      muted: "rgba(243,234,215,0.6)",
      faint: "rgba(243,234,215,0.4)",
      line: foil(ctx, 0, 0, W, H),
      title: "#dcc283",
      qrTile: "#f3ead7",
    };
  }
  const deep = mix(card.accent, "#111111", 0.18);
  return { bg: "#f8f5ee", ink: "#1c1b19", text: "#3a3833", muted: "#6f6a60", faint: "#a29c90", line: deep, title: deep, qrTile: null };
}

function luxeStock(ctx: CanvasRenderingContext2D, card: PersonCard, W: number, H: number, t: LuxeTone) {
  const m = Math.min(W, H);
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);
  if (card.style === "dark") {
    const lit = ctx.createRadialGradient(W * 0.3, H * 0.3, 0, W * 0.3, H * 0.3, Math.max(W, H) * 0.8);
    lit.addColorStop(0, hexAlpha(mix(card.accent, "#ffffff", 0.2), 0.18));
    lit.addColorStop(1, hexAlpha(card.accent, 0));
    ctx.fillStyle = lit;
    ctx.fillRect(0, 0, W, H);
    const vignette = ctx.createRadialGradient(W / 2, H / 2, m * 0.4, W / 2, H / 2, Math.max(W, H) * 0.8);
    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(1, "rgba(0,0,0,0.45)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);
    pinstripes(ctx, W, H, "rgba(255,255,255,0.022)", m * 0.014);
  } else {
    const warm = ctx.createRadialGradient(W * 0.35, H * 0.3, 0, W * 0.35, H * 0.3, Math.max(W, H) * 0.85);
    warm.addColorStop(0, "rgba(255,255,255,0.75)");
    warm.addColorStop(1, "rgba(222,210,184,0.3)");
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, W, H);
    pinstripes(ctx, W, H, "rgba(90,70,30,0.03)", m * 0.012);
  }
}

/** The code on a cream tile with a hairline border (dark stock) or straight on ivory, label below. */
function luxeQr(ctx: CanvasRenderingContext2D, card: PersonCard, t: LuxeTone, x: number, y: number, side: number, labelSize: number) {
  const pad = side * 0.07;
  if (t.qrTile) {
    ctx.fillStyle = t.qrTile;
    ctx.beginPath();
    ctx.roundRect(x - pad, y - pad, side + pad * 2, side + pad * 2, side * 0.04);
    ctx.fill();
  }
  ctx.strokeStyle = t.line;
  ctx.lineWidth = Math.max(1.5, side * 0.006);
  ctx.beginPath();
  ctx.roundRect(x - pad * 1.6, y - pad * 1.6, side + pad * 3.2, side + pad * 3.2, side * 0.05);
  ctx.stroke();
  drawQr(ctx, card.url, x, y, side, {
    fg: card.style === "dark" ? "#14130f" : "#1c1b19",
    bg: t.qrTile ?? "rgba(0,0,0,0)",
    quiet: 1,
    center: card.photoInQr ? { image: card.photo, initials: card.initials, color: card.accent } : null,
  });
  ctx.font = `500 ${labelSize}px ${sans()}`;
  setSpacing(ctx, labelSize * 0.3);
  ctx.textAlign = "center";
  ctx.fillStyle = t.title;
  ctx.fillText("SCAN TO CONNECT", x + side / 2 + labelSize * 0.15, y + side + pad * 1.6 + labelSize * 2.4);
  setSpacing(ctx, 0);
}

/**
 * Serif name, a short hairline, the headline in spaced small capitals and the roles, aligned on `x`.
 * Returns the block's height; with `draw` false it only measures.
 */
function luxeText(
  ctx: CanvasRenderingContext2D,
  card: PersonCard,
  t: LuxeTone,
  x: number,
  top: number,
  maxW: number,
  sizes: { name: number; title: number; roles: number },
  align: CanvasTextAlign,
  draw: boolean,
) {
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  const name = fitOrClip(ctx, card.name, serif(), 600, sizes.name, sizes.name * 0.6, maxW);
  let y = top + name.size * 0.78;
  if (draw) {
    ctx.font = `600 ${name.size}px ${serif()}`;
    ctx.fillStyle = t.ink;
    ctx.fillText(name.text, x, y);
  }
  y += sizes.name * 0.5;
  const ruleW = sizes.name * 1.1;
  const ruleX = align === "center" ? x - ruleW / 2 : x;
  if (draw) {
    ctx.fillStyle = t.line;
    ctx.fillRect(ruleX, y, ruleW, Math.max(2, sizes.name * 0.035));
  }
  y += sizes.name * 0.32;
  const headline = card.headline.trim();
  if (headline) {
    // Spaced capitals when they fit; a long headline falls back to normal case rather than being cut.
    let spacing = sizes.title * 0.2;
    setSpacing(ctx, spacing);
    let title = fitOrClip(ctx, headline.toUpperCase(), sans(), 500, sizes.title, sizes.title * 0.75, maxW);
    if (title.text.endsWith("…")) {
      spacing = sizes.title * 0.02;
      setSpacing(ctx, spacing);
      title = fitOrClip(ctx, headline, sans(), 500, sizes.title * 1.05, sizes.title * 0.7, maxW);
    }
    y += title.size * 1.25;
    if (draw) {
      ctx.font = `500 ${title.size}px ${sans()}`;
      ctx.fillStyle = t.title;
      ctx.fillText(title.text, x + (align === "center" ? spacing / 2 : 0), y);
    }
    setSpacing(ctx, 0);
  }
  const roles = card.roles.map((r) => r.trim()).filter(Boolean);
  if (roles.length) {
    const fitted = roleLines(ctx, roles, sizes.roles, sizes.roles * 0.8, maxW);
    if (fitted) {
      y += fitted.size * 0.55;
      ctx.font = `400 ${fitted.size}px ${sans()}`;
      for (const line of fitted.lines) {
        y += fitted.size * 1.45;
        if (draw) {
          ctx.fillStyle = t.muted;
          ctx.font = `400 ${fitted.size}px ${sans()}`;
          ctx.fillText(line, x, y);
        }
      }
    }
  }
  return y - top + sizes.roles * 0.3;
}

/**
 * Business card in the manner of a high-end printed card: plenty of space, a serif name over a
 * hairline, the title in spaced capitals, a vertical hairline, and the code small and framed.
 */
export function renderPocketLuxe(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POCKET;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = luxeTone(ctx, card, W, H);
  luxeStock(ctx, card, W, H, t);

  const side = 200;
  const qx = W - 92 - side;
  const qy = (H - side) / 2 - 22;
  luxeQr(ctx, card, t, qx, qy, side, 18);

  const divider = qx - 58;
  ctx.fillStyle = t.line;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(divider, 120, 1.5, H - 240);
  ctx.globalAlpha = 1;

  const left = 88;
  const colW = divider - left - 44;
  const footTop = footerStack(ctx, card, t, left, H - 70, colW, "left", card.linkTypes.length ? 44 : 0, 25);
  const sizes = { name: 64, title: 26, roles: 27 };
  const h = luxeText(ctx, card, t, left, 0, colW, sizes, "left", false);
  const space = footTop - 60;
  luxeText(ctx, card, t, left, Math.max(70, 70 + (space - 70 - h) / 2), colW, sizes, "left", true);
}

/** Desk card: a small monogram seal, the name block centred, then the framed code and the details. */
export function renderPosterLuxe(canvas: HTMLCanvasElement, card: PersonCard) {
  const { width: W, height: H } = POSTER;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const t = luxeTone(ctx, card, W, H);
  luxeStock(ctx, card, W, H, t);

  // Monogram seal: serif initials in a hairline ring.
  const ringR = 66;
  const ringY = 210;
  ctx.strokeStyle = t.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W / 2, ringY, ringR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = `600 ${ringR * 0.78}px ${serif()}`;
  ctx.textAlign = "center";
  const mono = ctx.measureText(card.initials || "?");
  ctx.fillStyle = t.title;
  ctx.fillText(card.initials || "?", W / 2, ringY + (mono.actualBoundingBoxAscent - mono.actualBoundingBoxDescent) / 2);

  const sizes = { name: 96, title: 34, roles: 36 };
  luxeText(ctx, card, t, W / 2, ringY + ringR + 90, W - 240, sizes, "center", true);

  const side = 400;
  const qy = 860;
  luxeQr(ctx, card, t, (W - side) / 2, qy, side, 24);
  footerStack(ctx, card, t, W / 2, H - 120, W - 240, "center", card.linkTypes.length ? 56 : 0, 30);
}

/** Just the code, 1024 px square, for slides, stickers and your own designs. */
export function renderQrOnly(canvas: HTMLCanvasElement, card: Pick<PersonCard, "url" | "photo" | "initials" | "accent" | "photoInQr">) {
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  drawQr(ctx, card.url, 0, 0, 1024, {
    quiet: 3,
    center: card.photoInQr ? { image: card.photo, initials: card.initials, color: card.accent } : null,
  });
}

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!safeImageSrc(src)) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Saves the canvas as a PNG that records `dpi`, so print software opens it at its real size. */
export function downloadCanvas(canvas: HTMLCanvasElement, filename: string, dpi = PRINT_DPI): Promise<void> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Couldn't create the image."));
        return;
      }
      void blob
        .arrayBuffer()
        .then((buf) => {
          downloadBlob(new Blob([new Uint8Array(setPngDpi(new Uint8Array(buf), dpi))], { type: "image/png" }), filename);
          resolve();
        })
        .catch(reject);
    }, "image/png");
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
