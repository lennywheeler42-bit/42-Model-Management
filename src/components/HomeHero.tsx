"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { ChevronDown, Play, X } from "lucide-react";

// A hero photo and where its face is, as "x% y%". Each frame is cut around the face,
// so no screen shape ever crops through it.
export type HeroFrame = { src: string; wide: string; narrow: string };

// Home page hero. Model photographs are portraits, so one photo stretched across a
// wide screen is cut through the face. Wide screens get three portraits side by
// side, each close to its own shape, faces in full; the logo sits over the middle
// photo's coat, never a face. Upright screens show one portrait at a time,
// cross-fading (never with reduced motion), and the logo sits low. The agency film plays full
// screen, uncropped, from "Watch the film".
export function HomeHero({ frames, film, header, logo }: { frames: HeroFrame[]; film: string; header: ReactNode; logo: ReactNode }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (frames.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % frames.length), 6000);
    return () => window.clearInterval(timer);
  }, [frames.length]);
  // Layout follows the screen's shape, not its width, so a column is never so thin
  // that it cuts a face: one portrait on upright screens, two side by side on
  // squarish ones, three across on wide ones (3:2 and wider).
  const duo = frames.slice(1, 3);
  const trio = frames.slice(0, 3);

  return <section className="relative h-[100svh] min-h-[560px] overflow-hidden bg-black text-white">
    <div className="absolute inset-0 [@media(min-aspect-ratio:1/1)]:hidden">
      {frames.map((frame, position) => <Image key={frame.src} src={frame.src} alt="" fill priority={position === 0} sizes="100vw" quality={90}
        style={{ objectPosition: frame.narrow }}
        className={`object-cover transition-opacity duration-[1600ms] ease-out ${position === index ? "opacity-100" : "opacity-0"}`} />)}
    </div>
    <div className="absolute inset-0 hidden grid-cols-2 gap-[2px] [@media(min-aspect-ratio:1/1)]:grid [@media(min-aspect-ratio:3/2)]:!hidden">
      {duo.map((frame) => <Frame key={frame.src} frame={frame} sizes="50vw" />)}
    </div>
    <div className="absolute inset-0 hidden grid-cols-3 gap-[2px] [@media(min-aspect-ratio:3/2)]:grid">
      {trio.map((frame) => <Frame key={frame.src} frame={frame} sizes="34vw" priority />)}
    </div>

    <div aria-hidden className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/70 via-black/30 to-transparent" />
    <div aria-hidden className="absolute inset-x-0 bottom-0 h-[50%] bg-gradient-to-t from-black/90 via-black/45 to-transparent [@media(min-aspect-ratio:3/2)]:h-40 [@media(min-aspect-ratio:3/2)]:from-black/50" />
    {header}
    {/* Low on upright and squarish screens; centered over the middle photo's coat on wide ones. */}
    <div className="relative z-10 flex h-full flex-col items-center justify-end px-6 pb-24 [@media(min-aspect-ratio:3/2)]:justify-center [@media(min-aspect-ratio:3/2)]:pb-0">
      <h1 className="m-0 leading-none">{logo}</h1>
    </div>
    <button type="button" onClick={() => setPlaying(true)} className="label-sm absolute bottom-7 left-5 z-10 flex items-center gap-3 text-white/80 transition-colors hover:text-white sm:left-8">
      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/60"><Play size={12} fill="currentColor" aria-hidden className="ml-0.5" /></span>
      Watch the film
    </button>
    <a href="#roster" aria-label="Scroll to the roster" className="absolute bottom-7 left-1/2 z-10 hidden -translate-x-1/2 text-white/70 transition-colors hover:text-white sm:block"><ChevronDown size={26} strokeWidth={1} aria-hidden /></a>
    {playing && <Film src={film} onClose={() => setPlaying(false)} />}
  </section>;
}

function Frame({ frame, sizes, priority = false }: { frame: HeroFrame; sizes: string; priority?: boolean }) {
  return <div className="relative min-w-0 overflow-hidden">
    <Image src={frame.src} alt="" fill priority={priority} sizes={sizes} quality={90} style={{ objectPosition: frame.wide }} className="object-cover" />
  </div>;
}

function Film({ src, onClose }: { src: string; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; previous?.focus(); };
  }, [onClose]);
  return <div role="dialog" aria-modal="true" aria-label="42 Model Management film" className="fixed inset-0 z-50 flex animate-[fade-in_.3s_ease-out] items-center justify-center bg-black">
    <video src={src} autoPlay controls playsInline className="max-h-full w-full max-w-6xl object-contain" />
    <button ref={close} type="button" onClick={onClose} aria-label="Close the film" className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center text-white hover:opacity-70"><X size={26} strokeWidth={1.25} aria-hidden /></button>
  </div>;
}
