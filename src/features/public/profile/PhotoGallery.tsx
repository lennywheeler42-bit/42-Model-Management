"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import { ArrowRight, ChevronLeft, ChevronRight, X } from "lucide-react";
import { categoryLabel, PORTFOLIO_CATEGORIES } from "@/features/media/portfolio";
import { justifiedRows, LANDSCAPE, rowImageSizes } from "../rows";
import { PHOTO_QUALITY, type ProfileImage } from "../types";

type Photo = ProfileImage & { caption?: string | null };

// Until a photo has loaded, assume a portrait; most model photos are 3:4.
const DEFAULT_RATIO = 0.75;

// The book: every photo at its own shape, large, with even gaps. Portraits pair up
// side by side (all photos in a row the same height), a landscape photo takes a
// row of its own, phones show one photo per row. Optional category filter. Any
// photo opens the full-screen viewer.
export function PhotoGallery({ id, photos, variant = "portfolio", label, filterable = false }: {
  id: string; photos: Photo[]; variant?: "portfolio" | "digitals"; label: string; filterable?: boolean;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState<string>("all");
  useEffect(() => {
    const onOpen = (event: Event) => { if ((event as CustomEvent<string>).detail === id) setOpen(0); };
    window.addEventListener("gallery:open", onOpen);
    return () => window.removeEventListener("gallery:open", onOpen);
  }, [id]);

  const present = useMemo(() => PORTFOLIO_CATEGORIES.filter((category) => category.value !== "digital" && photos.some((photo) => photo.category === category.value)), [photos]);
  const shown = filter === "all" ? photos : photos.filter((photo) => photo.category === filter);
  const digitals = variant === "digitals";
  const rows = justifiedRows(shown.map((photo) => ratios[photo.src] ?? DEFAULT_RATIO), digitals ? 4 : 2);
  const measure = useCallback((src: string, image: HTMLImageElement) => {
    if (!image.naturalWidth || !image.naturalHeight) return;
    const ratio = image.naturalWidth / image.naturalHeight;
    setRatios((current) => (Math.abs((current[src] ?? 0) - ratio) < 0.005 ? current : { ...current, [src]: ratio }));
  }, []);

  return <>
    {filterable && present.length > 1 && <div role="group" aria-label="Filter the portfolio" className="no-scrollbar -mx-4 mb-8 flex gap-6 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      {[{ value: "all", label: "All work" }, ...present].map((item) => <button key={item.value} type="button" aria-pressed={filter === item.value} onClick={() => setFilter(item.value)}
        className={`label-sm shrink-0 border-b pb-2 transition-colors ${filter === item.value ? "border-[var(--ink)] text-[var(--ink)]" : "border-transparent text-[var(--muted)] hover:text-[var(--ink)]"}`}>{item.label}</button>)}
    </div>}

    <ul aria-label={label} className={digitals ? "grid grid-cols-2 gap-3 sm:gap-4 md:block md:space-y-4" : "space-y-4 md:space-y-6"}>
      {rows.map((row) => { const half = row.length === 1 && row[0].ratio <= LANDSCAPE && !digitals; return <li key={row.map((item) => shown[item.index].src).join("|")}
        className={`${digitals ? "contents md:flex md:gap-4" : "flex flex-col gap-4 md:flex-row md:gap-6"} ${half ? "md:mx-auto md:w-1/2" : ""}`}>
        {row.map((item) => {
          const photo = shown[item.index];
          const caption = photo.caption;
          return <button key={photo.src} type="button" onClick={() => setOpen(photos.indexOf(photo))} aria-label={`Open photo ${photos.indexOf(photo) + 1} of ${photos.length}`}
            style={{ "--r": item.ratio } as CSSProperties}
            className="group block min-w-0 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ink)] md:[flex:var(--r)_1_0%]">
            <span className="relative block overflow-hidden bg-[#e9e6e0]" style={{ aspectRatio: item.ratio }}>
              {/* Measured on mount if already loaded (no onLoad fires for a photo that loaded
                  before the page became interactive), and on the element's own load event,
                  which still fires when a row is rearranged while the photo is loading. */}
              <Image src={photo.src} alt={photo.alt} fill quality={PHOTO_QUALITY} onLoad={(event) => measure(photo.src, event.currentTarget)}
                ref={(element: HTMLImageElement | null) => {
                  if (!element) return;
                  if (element.complete) measure(photo.src, element);
                  else element.addEventListener("load", () => measure(photo.src, element), { once: true });
                }}
                sizes={rowImageSizes(row, item, digitals ? { gap: 16, phone: "50vw" } : { gap: 24, phone: "100vw", half })}
                className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.015]" />
            </span>
            {caption && <span className="label-sm mt-3 block text-center !text-[9px] text-[var(--muted)]">{caption}</span>}
          </button>;
        })}
      </li>; })}
    </ul>
    {open !== null && <Lightbox photos={photos} start={open} onClose={() => setOpen(null)} />}
  </>;
}

export function ViewAllButton({ gallery, label = "View all" }: { gallery: string; label?: string }) {
  return <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("gallery:open", { detail: gallery }))}
    className="label-sm flex items-center gap-2 text-[var(--ink)] hover:opacity-60">{label} <ArrowRight size={13} aria-hidden /></button>;
}

// Full-screen viewer: the photo whole on near-black, cross-fading between photos.
// Arrow keys, swipe, Escape. The next and previous photos load in the background.
function Lightbox({ photos, start, onClose }: { photos: Photo[]; start: number; onClose: () => void }) {
  const [index, setIndex] = useState(start);
  const close = useRef<HTMLButtonElement>(null);
  const touch = useRef<number | null>(null);
  const step = useCallback((by: number) => setIndex((current) => (current + by + photos.length) % photos.length), [photos.length]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") step(1);
      if (event.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; previous?.focus(); };
  }, [onClose, step]);

  const near = new Set([index, (index + 1) % photos.length, (index - 1 + photos.length) % photos.length]);
  const photo = photos[index];
  const caption = photo.caption ?? categoryLabel(photo.category);
  return <div role="dialog" aria-modal="true" aria-label="Photo viewer" className="fixed inset-0 z-50 flex animate-[fade-in_.25s_ease-out] flex-col bg-[#0b0b0a] text-white"
    onTouchStart={(event) => { touch.current = event.touches[0].clientX; }}
    onTouchEnd={(event) => { if (touch.current === null) return; const moved = event.changedTouches[0].clientX - touch.current; touch.current = null; if (Math.abs(moved) > 50) step(moved < 0 ? 1 : -1); }}>
    <div className="flex items-center justify-between px-4 py-4 sm:px-8">
      <span className="text-[11px] font-500 tracking-[.18em] text-white/70">{String(index + 1).padStart(2, "0")} / {String(photos.length).padStart(2, "0")}</span>
      <button ref={close} type="button" onClick={onClose} aria-label="Close photo viewer" className="flex h-10 w-10 items-center justify-center hover:opacity-70"><X size={24} strokeWidth={1.25} aria-hidden /></button>
    </div>
    <div className="relative flex-1">
      {photos.map((item, position) => near.has(position) && <Image key={item.src} src={item.src} alt={position === index ? item.alt : ""} fill quality={PHOTO_QUALITY} sizes="100vw"
        className={`object-contain px-2 transition-opacity duration-500 ease-out sm:px-20 ${position === index ? "opacity-100" : "opacity-0"}`} />)}
      {photos.length > 1 && <>
        <button type="button" onClick={() => step(-1)} aria-label="Previous photo" className="absolute left-2 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center text-white/70 hover:text-white sm:flex sm:left-6"><ChevronLeft size={30} strokeWidth={1} aria-hidden /></button>
        <button type="button" onClick={() => step(1)} aria-label="Next photo" className="absolute right-2 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center text-white/70 hover:text-white sm:flex sm:right-6"><ChevronRight size={30} strokeWidth={1} aria-hidden /></button>
      </>}
    </div>
    <p className="label-sm px-4 py-5 text-center text-white/55">{caption ?? " "}</p>
  </div>;
}
