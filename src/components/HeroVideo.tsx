"use client";

import { useEffect, useRef } from "react";
import { heroFiles, type HeroEdit } from "@/lib/hero-videos";

// A silent video filling its (relative) parent. It starts by itself and loops for every
// visitor (owner, 2026-12-29), including those whose device asks for less motion: with
// Windows animations off the owner saw still pictures. There is no pause button, also by
// owner decision (it falls short of WCAG 2.2.2). The poster is the video's first frame, so
// the page paints at once and the video takes over unnoticed. Phones held upright get the tall cut. A wider screen
// cuts the floor, never a head: the frame is held at the top.
export function HeroVideo({ edit, className = "" }: { edit: HeroEdit; className?: string }) {
  const files = heroFiles(edit);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const start = () => { if (element.paused) element.play().catch(() => {}); };
    // Rests while off screen, and carries on when it is back.
    let visible = true;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start(); else element.pause();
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

  return (
    <div aria-hidden className={`absolute inset-0 overflow-hidden bg-black ${className}`}>
      <picture>
        <source media="(max-aspect-ratio: 1/1)" srcSet={files.tallPoster} />
        {/* Its own two sizes already; next/image has nothing to add. */}
        <img src={files.widePoster} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover object-top" />
      </picture>
      <video key={edit} ref={video} autoPlay muted loop playsInline preload="auto" tabIndex={-1} disablePictureInPicture
        className="absolute inset-0 h-full w-full object-cover object-top">
        <source media="(max-aspect-ratio: 1/1)" src={files.tall} type="video/mp4" />
        {/* 1440p only where a screen can show it: it is nearly twice the download. */}
        {files.max && <source media="(min-width: 1921px), (min-width: 1200px) and (min-resolution: 1.5dppx)" src={files.max} type="video/mp4" />}
        <source src={files.wide} type="video/mp4" />
      </video>
    </div>
  );
}
