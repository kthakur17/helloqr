"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { initials } from "@/components/Avatar";
import { useAccount } from "@/components/dashboard/DashboardShell";
import {
  BACK_STYLES,
  DOWNLOAD_SCALE,
  type BackStyle,
  type CardStyle,
  downloadBlob,
  downloadCanvas,
  loadCardFonts,
  loadImage,
  type PersonCard,
  type PhotoPosition,
  type PhotoSize,
  POCKET_PRINT,
  PRINT_DPI,
  renderPocketAurora,
  renderPocketBack,
  renderPocketBento,
  renderPocketBold,
  renderPocketCard,
  renderPocketCover,
  renderPocketLuxe,
  renderPocketPrint,
  renderPocketFrame,
  renderPocketMono,
  renderPocketSplit,
  renderPocketSpotlight,
  renderPocketTicket,
  renderPoster,
  renderPosterAurora,
  renderPosterBack,
  renderPosterBento,
  renderPosterBold,
  renderPosterCover,
  renderPosterLuxe,
  renderPosterFrame,
  renderPosterMono,
  renderPosterSplit,
  renderPosterSpotlight,
  renderPosterTicket,
  renderQrOnly,
  scaledCanvas,
  setCardFont,
  setCardScript,
  setCardSerif,
} from "@/lib/cards";
import { CARD_FONT_KEYS, CARD_FONTS, type CardFontKey, cardFontVariables, SCRIPT_FONT } from "@/lib/cardFonts";
import { hrefFor } from "@/lib/links";
import { qrSvg } from "@/lib/qr";
import { ACCENT_HEX } from "@/lib/types";

type Design = "pocket" | "poster" | "qr";
type Layout = "luxe" | "split" | "aurora" | "mono" | "cover" | "bold" | "frame" | "ticket" | "spotlight" | "bento" | "classic";

const LAYOUTS: { id: Layout; name: string }[] = [
  { id: "luxe", name: "Luxe" },
  { id: "split", name: "Split" },
  { id: "aurora", name: "Aurora" },
  { id: "mono", name: "Mono" },
  { id: "cover", name: "Cover" },
  { id: "bold", name: "Bold" },
  { id: "frame", name: "Frame" },
  { id: "ticket", name: "Ticket" },
  { id: "spotlight", name: "Spotlight" },
  { id: "bento", name: "Bento" },
  { id: "classic", name: "Classic" },
];

const RENDERERS: Record<Layout, { pocket: (c: HTMLCanvasElement, card: PersonCard) => void; poster: (c: HTMLCanvasElement, card: PersonCard) => void }> = {
  luxe: { pocket: renderPocketLuxe, poster: renderPosterLuxe },
  split: { pocket: renderPocketSplit, poster: renderPosterSplit },
  aurora: { pocket: renderPocketAurora, poster: renderPosterAurora },
  mono: { pocket: renderPocketMono, poster: renderPosterMono },
  cover: { pocket: renderPocketCover, poster: renderPosterCover },
  bold: { pocket: renderPocketBold, poster: renderPosterBold },
  frame: { pocket: renderPocketFrame, poster: renderPosterFrame },
  ticket: { pocket: renderPocketTicket, poster: renderPosterTicket },
  spotlight: { pocket: renderPocketSpotlight, poster: renderPosterSpotlight },
  bento: { pocket: renderPocketBento, poster: renderPosterBento },
  classic: { pocket: renderPocketCard, poster: renderPoster },
};

const DESIGNS: { id: Design; name: string; size: string; tip: string }[] = [
  {
    id: "pocket",
    name: "Business card",
    size: "90 × 60 mm",
    tip: "A 90 × 60 mm, 600 dpi print file: the background runs to the edges and everything that matters stays inside the central 80 × 50 mm (the dashed line in the preview).",
  },
  { id: "poster", name: "Desk card", size: "A6 · 105 × 148 mm", tip: "For a desk stand, a lanyard pouch, a booth or the back of a laptop." },
  { id: "qr", name: "QR only", size: "1024 px", tip: "For slides, stickers and your own designs. SVG stays sharp at any size." },
];

interface Options {
  design: Design;
  layout: Layout;
  bentoPhoto: boolean;
  style: CardStyle;
  photoInQr: boolean;
  pocketPosition: PhotoPosition;
  posterPosition: PhotoPosition;
  photoSize: PhotoSize;
  accentBar: boolean;
  showIcons: boolean;
  showContact: boolean;
  showLink: boolean;
  font: CardFontKey;
  back: BackStyle;
}

const DEFAULTS: Options = {
  design: "pocket",
  layout: "luxe",
  bentoPhoto: true,
  style: "light",
  photoInQr: false,
  pocketPosition: "beside",
  posterPosition: "above",
  photoSize: "l",
  accentBar: true,
  showIcons: true,
  showContact: true,
  showLink: false,
  font: "jakarta",
  back: "foil",
};

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: { id: T; text: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="disabled:opacity-40">
      <legend className="label">{label}</legend>
      <div className="grid gap-1 rounded-xl border border-line bg-surface-2 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={value === o.id}
            onClick={() => onChange(o.id)}
            className={`rounded-lg px-2 py-1.5 text-xs font-medium transition ${value === o.id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
          >
            {o.text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex items-start gap-3 ${disabled ? "opacity-40" : "cursor-pointer"}`}>
      <input type="checkbox" className="mt-0.5 size-4 accent-ink" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm font-medium text-ink">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );
}

// The back side's monogram is always set in the Classic (Playfair Display) serif.
setCardSerif(CARD_FONTS.playfair.heading);
setCardScript(SCRIPT_FONT);

/** On-screen only: the business card's 80 × 50 mm content zone inside the 90 × 60 mm print file. */
function SafeArea() {
  const x = (POCKET_PRINT.safeMm / POCKET_PRINT.widthMm) * 100;
  const y = (POCKET_PRINT.safeMm / POCKET_PRINT.heightMm) * 100;
  return (
    <span
      aria-hidden="true"
      title="Keep everything important inside this line"
      className="pointer-events-none absolute rounded-sm border border-dashed border-rose-500/80"
      style={{ left: `${x}%`, right: `${x}%`, top: `${y}%`, bottom: `${y}%` }}
    />
  );
}

export default function QrStudioPage() {
  const { username, profile } = useAccount();
  // v2: the default layout changed, so earlier saved choices start fresh.
  const storageKey = `hq:print:v2:${username}`;
  const [opts, setOpts] = useState<Options>(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      return saved ? { ...DEFAULTS, ...(JSON.parse(saved) as Partial<Options>) } : DEFAULTS;
    } catch {
      return DEFAULTS;
    }
  });
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  // Bumped when a font finishes loading, so the canvases redraw with it.
  const [, setFontTick] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backRef = useRef<HTMLCanvasElement>(null);
  const thumbRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const backThumbRefs = useRef<(HTMLCanvasElement | null)[]>([]);

  const set = <K extends keyof Options>(key: K, value: Options[K]) => setOpts((o) => ({ ...o, [key]: value }));

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(opts));
    } catch {
      // Private mode: settings just won't be remembered.
    }
  }, [opts, storageKey]);

  const qrUrl = `${window.location.origin}/${username}?s=qr`;
  const displayUrl = `${window.location.host}/${username}`;
  const contact = [profile.contactEmail, profile.contactPhone].filter(Boolean).join("  ·  ");

  useEffect(() => {
    let active = true;
    Promise.all([loadCardFonts(), loadImage(profile.photo)]).then(([, img]) => {
      if (active) {
        setPhoto(img);
        setReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, [profile.photo]);

  // Switch the canvas font, then redraw once its files have arrived.
  const fontKey: CardFontKey = opts.font in CARD_FONTS ? opts.font : "jakarta";
  useEffect(() => {
    let active = true;
    setCardFont(CARD_FONTS[fontKey]);
    void loadCardFonts().then(() => {
      if (active) {
        setFontTick((t) => t + 1);
      }
    });
    return () => {
      active = false;
    };
  }, [fontKey]);

  const classic = opts.layout === "classic";
  const luxe = opts.layout === "luxe";
  const backStyle: BackStyle = BACK_STYLES.some((b) => b.id === opts.back) ? opts.back : "foil";
  const position: PhotoPosition = !classic ? (opts.bentoPhoto ? "above" : "none") : opts.design === "poster" ? opts.posterPosition : opts.pocketPosition;
  const card: PersonCard = {
    name: profile.displayName,
    headline: profile.headline,
    roles: profile.roles,
    url: qrUrl,
    displayUrl,
    showLink: opts.showLink,
    accent: ACCENT_HEX[profile.accent],
    photo,
    initials: initials(profile.displayName),
    style: opts.style,
    photoInQr: opts.photoInQr,
    photoSize: opts.photoSize,
    photoPosition: position,
    accentBar: opts.accentBar,
    linkTypes: opts.showIcons ? profile.links.filter((l) => hrefFor(l)).map((l) => l.type) : [],
    contact: opts.showContact ? contact : "",
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !ready) {
      return;
    }
    setCardFont(CARD_FONTS[fontKey]);
    if (opts.design === "qr") {
      renderQrOnly(canvas, card);
      return;
    }
    const kind = opts.design;
    // Business cards go into the 90 × 60 mm print file; the desk card is drawn as it is.
    const front = (target: HTMLCanvasElement, layout: Layout) =>
      kind === "pocket" ? renderPocketPrint(target, (c) => RENDERERS[layout].pocket(c, card)) : RENDERERS[layout].poster(target, card);
    const back = (target: HTMLCanvasElement, style: BackStyle) =>
      kind === "pocket" ? renderPocketPrint(target, (c) => renderPocketBack(c, card, style)) : renderPosterBack(target, card, style);
    front(canvas, opts.layout);
    if (backRef.current) {
      back(backRef.current, backStyle);
    }
    BACK_STYLES.forEach((b, i) => {
      const thumb = backThumbRefs.current[i];
      if (thumb) {
        back(thumb, b.id);
      }
    });
    // Each thumbnail is the real design at full size, scaled down by CSS.
    LAYOUTS.forEach((layout, i) => {
      const thumb = thumbRefs.current[i];
      if (thumb) {
        front(thumb, layout.id);
      }
    });
  });

  /** Draws the chosen side again at DOWNLOAD_SCALE (600 dpi) rather than saving the 300 dpi preview. */
  async function downloadPng(side: "front" | "back" = "front") {
    const name = `helloqr-${username}-${opts.design}${side === "back" ? "-back" : ""}.png`;
    setBusy(true);
    try {
      setCardFont(CARD_FONTS[fontKey]);
      if (opts.design === "qr") {
        if (canvasRef.current) {
          await downloadCanvas(canvasRef.current, name);
        }
        return;
      }
      const S = DOWNLOAD_SCALE;
      const drawPocket = (c: HTMLCanvasElement) => (side === "back" ? renderPocketBack(c, card, backStyle) : RENDERERS[opts.layout].pocket(c, card));
      let out: HTMLCanvasElement;
      if (opts.design === "pocket") {
        out = document.createElement("canvas");
        renderPocketPrint(out, drawPocket, S);
      } else {
        out = scaledCanvas(S);
        if (side === "back") {
          renderPosterBack(out, card, backStyle);
        } else {
          RENDERERS[opts.layout].poster(out, card);
        }
      }
      await downloadCanvas(out, name, PRINT_DPI * S);
    } finally {
      setBusy(false);
    }
  }

  function downloadSvg() {
    downloadBlob(new Blob([qrSvg(qrUrl)], { type: "image/svg+xml" }), `helloqr-${username}.svg`);
  }

  const current = DESIGNS.find((d) => d.id === opts.design)!;
  const isCard = opts.design !== "qr";

  return (
    <div className={`space-y-6 ${cardFontVariables}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">QR &amp; print</h1>
          <p className="mt-1 text-muted">Your code never changes, so you can print it once and keep editing your card.</p>
        </div>
        <Link href="/dashboard/show" className="btn btn-ghost btn-sm">
          Show on this phone
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="panel space-y-6 p-5 sm:p-6">
          <fieldset>
            <legend className="label">Design</legend>
            <div className="space-y-2">
              {DESIGNS.map((d) => (
                <label
                  key={d.id}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 transition ${
                    opts.design === d.id ? "border-ink" : "border-line hover:bg-surface-2"
                  }`}
                >
                  <span>
                    <span className="block text-sm font-medium text-ink">{d.name}</span>
                    <span className="block text-xs text-muted">{d.size}</span>
                  </span>
                  <input type="radio" name="design" className="accent-ink" checked={opts.design === d.id} onChange={() => set("design", d.id)} />
                </label>
              ))}
            </div>
          </fieldset>

          {isCard && (
            <>
              <Segmented
                label="Style"
                value={opts.style}
                options={[
                  { id: "light", text: "Light" },
                  { id: "dark", text: "Dark" },
                ]}
                onChange={(v) => set("style", v)}
              />

              <fieldset>
                <legend className="label">Font</legend>
                <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Font">
                  {CARD_FONT_KEYS.map((key) => (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={fontKey === key}
                      onClick={() => set("font", key)}
                      className={`rounded-lg border px-1 py-2 text-center transition ${
                        fontKey === key ? "border-ink bg-surface text-ink" : "border-line text-muted hover:bg-surface-2 hover:text-ink"
                      }`}
                    >
                      <span className="block text-lg leading-none" style={{ fontFamily: CARD_FONTS[key].heading, fontWeight: CARD_FONTS[key].headingWeight }}>
                        Aa
                      </span>
                      <span className="mt-1 block text-[0.68rem] font-medium">{CARD_FONTS[key].label}</span>
                    </button>
                  ))}
                </div>
              </fieldset>

              {luxe ? (
                <p className="text-xs text-muted">Luxe keeps the card clean: no photo, just your name, title and code.</p>
              ) : !classic ? (
                <Segmented
                  label="Photo"
                  value={opts.bentoPhoto ? "show" : "hide"}
                  options={[
                    { id: "show", text: "Show" },
                    { id: "hide", text: "Hide" },
                  ]}
                  onChange={(v) => set("bentoPhoto", v === "show")}
                />
              ) : opts.design === "pocket" ? (
                <Segmented
                  label="Photo"
                  value={opts.pocketPosition}
                  options={[
                    { id: "beside", text: "Beside" },
                    { id: "above", text: "Above" },
                    { id: "panel", text: "Panel" },
                    { id: "none", text: "Hide" },
                  ]}
                  onChange={(v) => set("pocketPosition", v)}
                />
              ) : (
                <Segmented
                  label="Photo"
                  value={opts.posterPosition === "none" ? "none" : "above"}
                  options={[
                    { id: "above", text: "Show" },
                    { id: "none", text: "Hide" },
                  ]}
                  onChange={(v) => set("posterPosition", v)}
                />
              )}

              <Segmented
                label="Photo size"
                value={opts.photoSize}
                disabled={position === "none" || luxe}
                options={[
                  { id: "s", text: "Small" },
                  { id: "m", text: "Medium" },
                  { id: "l", text: "Large" },
                ]}
                onChange={(v) => set("photoSize", v)}
              />

              <div className="space-y-3">
                <p className="label mb-0">Details</p>
                <Toggle
                  label="Profile icons"
                  hint="LinkedIn, X, GitHub… so people know where to find you."
                  checked={opts.showIcons}
                  onChange={(v) => set("showIcons", v)}
                />
                <Toggle
                  label="Email & phone"
                  hint={contact ? "From the Contact card section of your profile." : "Add them under Profile → Contact card first."}
                  checked={opts.showContact && !!contact}
                  disabled={!contact}
                  onChange={(v) => set("showContact", v)}
                />
                <Toggle
                  label="Show my link"
                  hint="Prints your card's web address, for people who'd rather type it."
                  checked={opts.showLink}
                  onChange={(v) => set("showLink", v)}
                />
                {classic && (
                  <Toggle label="Accent colour bar" hint="Uses your card's accent colour." checked={opts.accentBar} onChange={(v) => set("accentBar", v)} />
                )}
              </div>
            </>
          )}

          <Toggle
            label="Photo in the middle of the code"
            hint="Uses extra error correction so it still scans. Test with your phone before printing."
            checked={opts.photoInQr}
            onChange={(v) => set("photoInQr", v)}
          />

          <div className="space-y-2 border-t border-line-soft pt-5">
            <button type="button" className="btn btn-primary w-full" onClick={() => downloadPng("front")} disabled={!ready || busy}>
              {busy ? "Preparing…" : isCard ? "Download front" : "Download PNG"}
            </button>
            {isCard && (
              <button type="button" className="btn btn-ghost w-full" onClick={() => downloadPng("back")} disabled={!ready || busy}>
                Download back
              </button>
            )}
            {opts.design === "qr" && (
              <button type="button" className="btn btn-ghost w-full" onClick={downloadSvg}>
                Download SVG
              </button>
            )}
            <p className="text-xs text-muted">{current.tip}</p>
          </div>
        </div>

        <div className="space-y-4 self-start lg:sticky lg:top-32">
          {opts.design !== "qr" && (
            <div>
              <p className="label">Card design</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6" role="radiogroup" aria-label="Card design">
                {LAYOUTS.map((layout, i) => (
                  <button
                    key={layout.id}
                    type="button"
                    role="radio"
                    aria-checked={opts.layout === layout.id}
                    onClick={() => set("layout", layout.id)}
                    className={`group rounded-xl p-1.5 text-center transition ${
                      opts.layout === layout.id ? "bg-surface shadow-[var(--tile-shadow)] ring-2 ring-ink" : "hover:bg-surface"
                    }`}
                  >
                    <canvas
                      ref={(el) => {
                        thumbRefs.current[i] = el;
                      }}
                      className={`mx-auto h-auto w-full rounded-md ring-1 ring-line ${opts.design === "poster" ? "max-w-[4.5rem]" : ""}`}
                      aria-hidden="true"
                    />
                    <span className={`mt-1.5 block text-xs font-semibold ${opts.layout === layout.id ? "text-ink" : "text-muted group-hover:text-ink"}`}>
                      {layout.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {opts.design !== "qr" && (
            <div>
              <p className="label">Back design</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" role="radiogroup" aria-label="Back design">
                {BACK_STYLES.map((back, i) => (
                  <button
                    key={back.id}
                    type="button"
                    role="radio"
                    aria-checked={backStyle === back.id}
                    onClick={() => set("back", back.id)}
                    className={`group rounded-xl p-1.5 text-center transition ${
                      backStyle === back.id ? "bg-surface shadow-[var(--tile-shadow)] ring-2 ring-ink" : "hover:bg-surface"
                    }`}
                  >
                    <canvas
                      ref={(el) => {
                        backThumbRefs.current[i] = el;
                      }}
                      className={`mx-auto h-auto w-full rounded-md ring-1 ring-line ${opts.design === "poster" ? "max-w-[4.5rem]" : ""}`}
                      aria-hidden="true"
                    />
                    <span className={`mt-1.5 block text-xs font-semibold ${backStyle === back.id ? "text-ink" : "text-muted group-hover:text-ink"}`}>
                      {back.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grid min-h-80 place-items-center rounded-2xl border border-line bg-surface-2 p-4 sm:p-8">
            {!ready && <div className="skeleton aspect-[7/4] w-full max-w-xl" />}
            <div className={`grid w-full place-items-center gap-5 ${isCard && opts.design === "poster" ? "sm:grid-cols-2" : ""} ${ready ? "" : "hidden"}`}>
              <figure className="grid place-items-center">
                <div className="relative max-w-full">
                  <canvas
                    ref={canvasRef}
                    className="block h-auto max-h-[60dvh] w-auto max-w-full rounded-xl shadow-lg ring-1 ring-line"
                    aria-label={`${current.name} preview${isCard ? ", front" : ""}`}
                    role="img"
                  />
                  {opts.design === "pocket" && <SafeArea />}
                </div>
                {isCard && <figcaption className="mt-2 text-xs font-semibold text-muted">Front</figcaption>}
              </figure>
              {isCard && (
                <figure className="grid place-items-center">
                  <div className="relative max-w-full">
                    <canvas
                      ref={backRef}
                      className="block h-auto max-h-[60dvh] w-auto max-w-full rounded-xl shadow-lg ring-1 ring-line"
                      aria-label={`${current.name} preview, back`}
                      role="img"
                    />
                    {opts.design === "pocket" && <SafeArea />}
                  </div>
                  <figcaption className="mt-2 text-xs font-semibold text-muted">Back</figcaption>
                </figure>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="panel p-5 text-sm text-muted sm:p-6">
        <p className="font-medium text-ink">Before you print</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Scan the preview on your screen with your phone camera and check it opens your card.</li>
          <li>Keep the code at least 2 cm wide on paper; bigger is better for posters people scan from a distance.</li>
          <li>
            The code points to <span className="font-medium text-ink">{displayUrl}</span>, so edits to your card never need a reprint.
          </li>
        </ul>
      </div>
    </div>
  );
}
