"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { heroFiles, type HeroEdit } from "@/lib/hero-videos";

// A silent video filling its (relative) parent. It starts by itself and loops for every
// visitor (owner, 2026-12-29), including those whose device asks for less motion: with
// Windows animations off the owner saw still pictures. So the pause button must stay
// (WCAG 2.2.2). The poster is the video's first frame, so the page paints at once and
// the video takes over unnoticed. Phones held upright get the tall cut. A wider screen
// cuts the floor, never a head: the frame is held at the top.
export function HeroVideo({ edit, className = "", buttonClassName = "bottom-6 right-5 sm:right-8" }: { edit: HeroEdit; className?: string; buttonClassName?: string }) {
  const files = heroFiles(edit);
  const video = useRef<HTMLVideoElement>(null);
  const wanted = useRef(true);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    wanted.current = true;
    const start = () => { if (wanted.current && element.paused) element.play().catch(() => {}); };
    // Rests while off screen, and carries on when it is back.
    let visible = true;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start(); else element.pause();
      setPlaying(!element.paused);
    });
    observer.observe(element);
    start();
    // Some phones refuse to start a video by themselves (iPhone Low Power Mode) but allow
    // it from a touch, and browsers may stop it in a background tab: try again then.
    const retry = () => { if (visible && !document.hidden) start(); };
    const events = ["touchend", "click", "keydown"] as const;
    events.forEach((name) => window.addEventListener(name, retry, { passive: true }));
    document.addEventListener("visibilitychange", retry);
    // A turned phone or resized window gets the other cut.
    const upright = window.matchMedia("(max-aspect-ratio: 1/1)");
    const swap = () => { element.load(); retry(); };
    upright.addEventListener("change", swap);
    return () => {
      observer.disconnect();
      events.forEach((name) => window.removeEventListener(name, retry));
      document.removeEventListener("visibilitychange", retry);
      upright.removeEventListener("change", swap);
    };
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
      <video key={edit} ref={video} autoPlay muted loop playsInline preload="auto" tabIndex={-1} disablePictureInPicture
        onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)}
        className="absolute inset-0 h-full w-full object-cover object-top">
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
