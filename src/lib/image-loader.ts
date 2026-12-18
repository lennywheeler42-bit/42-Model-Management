"use client";

// Images are resized by Supabase Storage, not by Vercel. The site ran out of
// Vercel's monthly image-optimisation allowance on 2026-12-19 (new photos
// answered 402 and showed broken), and Supabase already holds every public
// photo. Files on this site (/media, /brand) are small and served as they are.
const PUBLIC_OBJECT = "/storage/v1/object/public/";
const RENDER = "/storage/v1/render/image/public/";
// Supabase transforms images up to 2500 px wide.
const MAX_WIDTH = 2500;

export default function supabaseImageLoader({ src, width, quality }: { src: string; width: number; quality?: number }) {
  const at = src.indexOf(PUBLIC_OBJECT);
  if (!src.startsWith("https://") || at < 0) return width ? `${src}${src.includes("?") ? "&" : "?"}w=${width}` : src;
  const url = new URL(src.slice(0, at) + RENDER + src.slice(at + PUBLIC_OBJECT.length));
  url.searchParams.set("width", String(Math.min(width, MAX_WIDTH)));
  url.searchParams.set("quality", String(quality ?? 75));
  url.searchParams.set("resize", "contain");
  return url.href;
}
