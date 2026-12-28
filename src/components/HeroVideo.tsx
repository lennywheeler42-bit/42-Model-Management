"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { heroFiles, type HeroEdit } from "@/lib/hero-videos";

// A silent, looping video filling its (relative) parent. The poster is the video's
// first frame, so the page paints at once and the video takes over unnoticed; it is
// also all that visitors who prefer less motion see, until they press play. Phones
// held upright get the tall cut. Anything that moves for more than five seconds
// needs a way to stop it (WCAG 2.2.2), hence the button. A wider screen cuts the floor,
// never a head: the frame is held at the top.
export function HeroVideo({ edit, className = "", buttonClassName = "bottom-6 right-5 sm:right-8" }: { edit: HeroEdit; className?: string; buttonClassName?: string }) {
  const files = heroFiles(edit);
  const video = useRef<HTMLVideoElement>(null);
  const wanted = useRef(true);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    wanted.current = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Plays only while on screen. A browser may refuse (battery saver): the poster stays.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && wanted.current) element.play().catch(() => {});
      else element.pause();
    });
    observer.observe(element);
    // A turned phone or resized window gets the other cut.
    const upright = window.matchMedia("(max-aspect-ratio: 1/1)");
    const swap = () => { element.load(); if (wanted.current) element.play().catch(() => {}); };
    upright.addEventListener("change", swap);
    return () => { observer.disconnect(); upright.removeEventListener("change", swap); };
  }, [edit]);

  const toggle = () => {
    const element = video.current;
    if (!element) return;
    wanted.current = element.paused;
    if (element.paused) element.play().catch(() => {});
    else element.pause();
  };

  return <>
    <div aria-hidden className={`absolute inset-0 overflow-hidden bg-black ${className}`}>
      <picture>
        <source media="(max-aspect-ratio: 1/1)" srcSet={files.tallPoster} />
        {/* Its own two sizes already; next/image has nothing to add. */}
        <img src={files.widePoster} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover object-top" />
      </picture>
      <video key={edit} ref={video} muted loop playsInline preload="none" tabIndex={-1} disablePictureInPicture
        onPlaying={() => { setPlaying(true); setStarted(true); }} onPause={() => setPlaying(false)}
        className={`absolute inset-0 h-full w-full object-cover object-top ${started ? "opacity-100" : "opacity-0"}`}>
        <source media="(max-aspect-ratio: 1/1)" src={files.tall} type="video/mp4" />
        <source src={files.wide} type="video/mp4" />
      </video>
    </div>
    <button type="button" onClick={toggle} aria-label={playing ? "Pause the background video" : "Play the background video"}
      className={`absolute z-20 flex h-9 w-9 items-center justify-center rounded-full border border-white/60 bg-black/30 text-white transition-colors hover:bg-black/60 ${buttonClassName}`}>
      {playing ? <Pause size={12} fill="currentColor" aria-hidden /> : <Play size={12} fill="currentColor" aria-hidden className="ml-0.5" />}
    </button>
  </>;
}
