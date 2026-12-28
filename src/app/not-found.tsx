import Link from "next/link";
import { HeroVideo } from "@/components/HeroVideo";
import { BrandLogo } from "@/components/BrandLogo";

export const metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return <main className="relative grid min-h-screen place-items-center overflow-hidden bg-black px-6 text-white">
    <HeroVideo edit="studio" />
    <div aria-hidden className="absolute inset-0 bg-black/70" />
    <div className="relative z-10 max-w-md text-center">
      <Link href="/" className="mx-auto block w-fit" aria-label="42 Model Management — home"><BrandLogo variant="markSmall" className="h-14 w-auto" /></Link>
      <p className="mt-10 text-[10px] font-800 uppercase tracking-[.2em] text-white/75">404</p>
      <h1 className="mt-3 display text-5xl leading-none">Page not found</h1>
      <p className="mt-5 text-sm leading-6 text-white/75">The page you are looking for has moved, is no longer public, or never existed.</p>
      <div className="mt-10 flex flex-wrap justify-center gap-6 text-[10px] font-800 uppercase tracking-[.16em]">
        <Link href="/models" className="border-b border-white pb-1">Browse talent</Link>
        <Link href="/" className="border-b border-transparent pb-1 text-white/75 hover:border-white hover:text-white">Home</Link>
      </div>
    </div>
  </main>;
}
