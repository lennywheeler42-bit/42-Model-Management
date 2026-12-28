import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Play } from "lucide-react";
import type { CSSProperties } from "react";
import { HeroVideo } from "@/components/HeroVideo";
import { PHOTO_QUALITY, type ProfileImage } from "../types";

// The longest word of a name, in em of the display face (uppercase letters average
// about 0.7em; 0.75 leaves room for wide ones such as M and W).
export function nameWidth(name: string) {
  const longest = Math.max(1, ...name.split(/\s+/).map((word) => word.length));
  return Number((longest * 0.75).toFixed(2));
}

// The first impression: the cover photograph, whole and large, on black, beside
// the name, the model's category, measurements and the booking button. Nothing is
// cropped: the photo keeps its own shape (object-contain on black), so the
// photographer's frame is what the client sees. On phones the cover comes first,
// then the same details underneath. Behind both, very dark, runs the studio film: the
// camera and no people, so nobody but the model is ever seen on their page.
export function ProfileHero({ cover, name, categories, stats, bookingHref, firstName, hasDigitals, hasVideo, backHref }: {
  cover: ProfileImage; name: string; categories: string[]; stats: { label: string; value: string }[];
  bookingHref: string; firstName: string; hasDigitals: boolean; hasVideo: boolean; backHref: string;
}) {
  return <section aria-label={`${name}, cover`} className="relative overflow-hidden bg-[#0b0b0a] text-white">
    <HeroVideo edit="studio" />
    <div aria-hidden className="absolute inset-0 bg-black/55" />
    {/* Wide screens: photo and details meet at the middle of the page and the whole
        first screen fits a laptop, booking button included. */}
    <div className="relative mx-auto grid max-w-[1600px] lg:h-[100svh] lg:max-h-[1000px] lg:min-h-[640px] lg:grid-cols-2">
      <div className="relative h-[78svh] min-h-[460px] min-w-0 lg:h-auto">
        <Image src={cover.src} alt={cover.alt} fill priority quality={PHOTO_QUALITY} sizes="(max-width: 1024px) 100vw, 50vw"
          className="animate-[fade-in_1.2s_ease-out] object-contain object-center pt-16 lg:object-right lg:pb-10 lg:pl-10 lg:pr-8 lg:pt-24" />
      </div>

      <div className="flex min-w-0 flex-col justify-end px-5 pb-12 pt-10 sm:px-10 lg:max-w-[600px] lg:justify-center lg:pb-10 lg:pl-8 lg:pr-12 lg:pt-24">
        <Link href={backHref} className="label-sm mb-8 hidden w-fit items-center gap-2 text-white/55 hover:text-white lg:inline-flex"><ArrowLeft size={13} aria-hidden /> Roster</Link>
        {categories.length > 0 && <p className="label-sm text-white/60">{categories.join("  ·  ")}</p>}
        {/* The name's usual size, made just small enough that its longest word fits the
            column (--k: that word's width in em). A long surname such as "Vladimirovna"
            otherwise pushed the page wider than a phone screen. */}
        <h1 style={{ "--k": nameWidth(name) } as CSSProperties}
          className="display mt-4 text-[length:min(44px,calc((100vw_-_40px)/var(--k)))] uppercase leading-[.88] tracking-[-.01em] [overflow-wrap:anywhere] sm:text-[length:min(clamp(44px,5.2vw,96px),calc((100vw_-_80px)/var(--k)))] lg:text-[length:min(clamp(44px,5.2vw,96px),calc((min(50vw,600px)_-_80px)/var(--k)))]">{name}</h1>

        {stats.length > 0 && <dl className="mt-8 grid grid-cols-3 gap-x-6 gap-y-5 border-t border-white/15 pt-6 sm:grid-cols-4 lg:grid-cols-3">
          {stats.map((stat) => <div key={stat.label} className="min-w-0">
            <dt className="label-sm !text-[9px] text-white/50">{stat.label}</dt>
            <dd className="mt-2">
              <span className="serif block text-[21px] leading-none">{stat.value.split(" / ")[0]}</span>
              {stat.value.includes(" / ") && <span className="mt-1 block text-[10px] tracking-[.08em] text-white/45">{stat.value.split(" / ").slice(1).join(" / ")}</span>}
            </dd>
          </div>)}
        </dl>}

        <div className="mt-8 flex flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
          <a href={bookingHref} target="_blank" rel="noopener noreferrer" className="label flex flex-1 items-center justify-center gap-4 bg-white px-8 py-[18px] text-[var(--ink)] transition-colors hover:bg-white/85">Book {firstName} <ArrowRight size={15} aria-hidden /></a>
          {hasDigitals && <a href="#digitals" className="label flex flex-1 items-center justify-center border border-white/35 px-8 py-[18px] transition-colors hover:border-white">Digitals</a>}
        </div>
        {hasVideo && <a href="#video" className="label mt-6 flex w-fit items-center gap-3 text-white/80 hover:text-white">
          <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/60"><Play size={13} fill="currentColor" aria-hidden className="ml-0.5" /></span>
          Watch video
        </a>}
      </div>
    </div>
  </section>;
}
