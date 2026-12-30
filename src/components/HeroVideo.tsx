"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { heroFiles, type HeroEdit } from "@/lib/hero-videos";

// Seconds before the end of a film at which the next one starts loading.
const AHEAD = 20;

// A video filling its (relative) parent, over and over; with "then", a second one follows
// it before it comes round again. It starts by itself for every visitor (owner, 2026-12-29), including those whose device asks
// for less motion: with Windows animations off the owner saw still pictures. There is no
// pause button, also by owner decision (it falls short of WCAG 2.2.2). The poster is the
// first video's first frame, so the page paints at once and the video takes over unnoticed.
// Phones held upright get the tall cut. A wider screen cuts the floor, never a head: the
// frame is held at the top.
//
// It starts silent, because browsers refuse to start a video with sound by itself. "sound"
// turns it on, and must change inside a click or tap (flushSync); onSoundBlocked is called
// if the browser refuses even then.
export function HeroVideo({ edit: first, then, sound = false, onSoundBlocked, className = "" }: {
  edit: HeroEdit; then?: HeroEdit; sound?: boolean; onSoundBlocked?: () => void; className?: string;
}) {
  const edits = then ? [first, then] : [first];
  const box = useRef<HTMLDivElement>(null);
  const showing = useRef(0);
  const [shown, setShown] = useState(0);
  const wants = useRef({ sound, onSoundBlocked });
  const poster = heroFiles(first);
  const list = edits.join();

  // Before anything else on a click, while the browser still counts it as the visitor's.
  useLayoutEffect(() => {
    wants.current = { sound, onSoundBlocked };
    const videos = [...(box.current?.querySelectorAll("video") ?? [])];
    videos.forEach((video, index) => {
      video.muted = !sound;
      // iPhones allow sound only from a video that was itself loaded or played on a tap.
      if (sound && index !== showing.current && video.networkState !== video.NETWORK_LOADING && video.readyState === 0) video.load();
    });
  }, [sound, onSoundBlocked]);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const videos = [...element.querySelectorAll("video")];
    const upright = window.matchMedia("(max-aspect-ratio: 1/1)");
    let visible = true;
    showing.current = 0;

    const start = () => {
      const video = videos[showing.current];
      if (!visible || document.hidden || !video.paused) return;
      video.play().catch((error: unknown) => {
        // Refused because of the sound: carry on without it rather than stop.
        if (video.muted || !(error instanceof DOMException) || error.name !== "NotAllowedError") return;
        videos.forEach((each) => { each.muted = true; });
        wants.current.onSoundBlocked?.();
        video.play().catch(() => {});
      });
    };
    const rest = () => videos.forEach((video) => video.pause());
    const listening = new AbortController();
    const { signal } = listening;

    if (videos.length > 1) videos.forEach((video, index) => {
      const next = (index + 1) % videos.length;
      video.addEventListener("timeupdate", () => {
        if (index !== showing.current || !(video.duration - video.currentTime < AHEAD)) return;
        if (videos[next].preload !== "auto") videos[next].preload = "auto";
      }, { signal });
      const advance = () => {
        if (index !== showing.current) return;
        showing.current = next;
        start();
      };
      video.addEventListener("ended", advance, { signal });
      // The last frame stays up until the next film is really moving; then this one goes
      // back to its beginning, ready for its turn.
      video.addEventListener("playing", () => {
        if (index !== showing.current) return;
        setShown(index);
        videos.forEach((other) => { if (other !== video && other.currentTime > 0) { other.pause(); other.currentTime = 0; } });
      }, { signal });
    });

    // Rests while off screen, and carries on when it is back.
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start(); else rest();
    });
    observer.observe(element);
    start();
    // Some phones refuse to start a video by themselves (iPhone Low Power Mode) but allow
    // it from a touch, and browsers may stop it in a background tab: try again then. With
    // sound on, a tab in the background goes quiet.
    (["touchend", "click", "keydown"] as const).forEach((name) => window.addEventListener(name, start, { passive: true, signal }));
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) start(); else if (wants.current.sound) rest();
    }, { signal });
    // A turned phone or resized window gets the other cut, of the film it was on.
    upright.addEventListener("change", () => {
      videos.forEach((video, index) => { if (index === showing.current || video.readyState > 0) video.load(); });
      start();
    }, { signal });
    return () => { observer.disconnect(); listening.abort(); };
  }, [list]);

  return (
    <div ref={box} aria-hidden className={`absolute inset-0 overflow-hidden bg-black ${className}`}>
      <picture>
        <source media="(max-aspect-ratio: 1/1)" srcSet={poster.tallPoster} />
        {/* Its own two sizes already; next/image has nothing to add. */}
        <img src={poster.widePoster} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover object-top" />
      </picture>
      {edits.map((edit, index) => {
        const files = heroFiles(edit);
        return (
          <video key={edit} data-edit={edit} autoPlay={index === 0} muted loop={edits.length === 1} playsInline preload={index === 0 ? "auto" : "none"} tabIndex={-1} disablePictureInPicture
            className={`absolute inset-0 h-full w-full object-cover object-top ${index === shown ? "" : "opacity-0"}`}>
            <source media="(max-aspect-ratio: 1/1)" src={files.tall} type="video/mp4" />
            {/* 1440p only where a screen can show it: it is nearly twice the download. */}
            {files.max && <source media="(min-width: 1921px), (min-width: 1200px) and (min-resolution: 1.5dppx)" src={files.max} type="video/mp4" />}
            <source src={files.wide} type="video/mp4" />
          </video>
        );
      })}
    </div>
  );
}
