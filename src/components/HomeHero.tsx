"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ChevronDown, Play, Volume2, VolumeX, X } from "lucide-react";
import { HeroVideo } from "./HeroVideo";

// Home page hero: two films one after the other, full screen, with the logo low over them so it
// never covers a face. Browsers only start a video by itself when it is silent, so the
// sound is turned on with the button. The agency film, with sound, plays from
// "Watch the film".
export function HomeHero({ film, header, logo }: { film: string; header: ReactNode; logo: ReactNode }) {
  const [playing, setPlaying] = useState(false);
  const [sound, setSound] = useState(false);
  const soundBlocked = useCallback(() => setSound(false), []);

  return <section className="relative h-[100svh] min-h-[560px] overflow-hidden bg-black text-white">
    <HeroVideo edit="opening" then="home" sound={sound && !playing} onSoundBlocked={soundBlocked} />
    <div aria-hidden className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/70 via-black/30 to-transparent" />
    <div aria-hidden className="absolute inset-x-0 bottom-0 h-[60%] bg-gradient-to-t from-black/90 via-black/50 to-transparent" />
    {header}
    <div className="pointer-events-none relative z-10 flex h-full flex-col items-center justify-end px-6 pb-24">
      <h1 className="m-0 leading-none">{logo}</h1>
    </div>
    <button type="button" onClick={() => setPlaying(true)} className="label-sm absolute bottom-7 left-5 z-10 flex items-center gap-3 text-white/80 transition-colors hover:text-white sm:left-8">
      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/60"><Play size={12} fill="currentColor" aria-hidden className="ml-0.5" /></span>
      Watch the film
    </button>
    {/* flushSync: the video must be unmuted within the tap itself, or phones refuse. */}
    <button type="button" onClick={() => flushSync(() => setSound(!sound))} className="label-sm absolute bottom-7 right-5 z-10 flex items-center gap-3 text-white/80 transition-colors hover:text-white sm:right-8">
      {sound ? "Mute" : "Play sound"}
      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/60">{sound ? <Volume2 size={15} strokeWidth={1.5} aria-hidden /> : <VolumeX size={15} strokeWidth={1.5} aria-hidden />}</span>
    </button>
    <a href="#roster" aria-label="Scroll to the roster" className="absolute bottom-7 left-1/2 z-10 hidden -translate-x-1/2 text-white/70 transition-colors hover:text-white sm:block"><ChevronDown size={26} strokeWidth={1} aria-hidden /></a>
    {playing && <Film src={film} onClose={() => setPlaying(false)} />}
  </section>;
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
