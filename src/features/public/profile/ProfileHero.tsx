import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Play } from "lucide-react";
import { PHOTO_QUALITY, type ProfileImage } from "../types";

// The first impression: the cover photograph, whole and large, on black, beside
// the name, the model's category, measurements and the booking button. Nothing is
// cropped: the photo keeps its own shape (object-contain on black), so the
// photographer's frame is what the client sees. On phones the cover comes first,
// then the same details underneath.
export function ProfileHero({ cover, name, categories, stats, bookingHref, firstName, hasDigitals, hasVideo, backHref }: {
  cover: ProfileImage; name: string; categories: string[]; stats: { label: string; value: string }[];
  bookingHref: string; firstName: string; hasDigitals: boolean; hasVideo: boolean; backHref: string;
}) {
  return <section aria-label={`${name}, cover`} className="bg-[#0b0b0a] text-white">
    <div className="mx-auto grid max-w-[1600px] lg:min-h-[min(100svh,1000px)] lg:grid-cols-[minmax(0,1.25fr)_minmax(380px,.75fr)]">
      <div className="relative h-[78svh] min-h-[460px] lg:h-auto">
        <Image src={cover.src} alt={cover.alt} fill priority quality={PHOTO_QUALITY} sizes="(max-width: 1024px) 100vw, 62vw"
          className="animate-[fade-in_1.2s_ease-out] object-contain object-center pt-16 lg:py-24 lg:pl-10" />
      </div>

      <div className="flex flex-col justify-end px-5 pb-12 pt-10 sm:px-10 lg:pb-20 lg:pl-6 lg:pr-14 lg:pt-32">
        <Link href={backHref} className="label-sm mb-10 hidden w-fit items-center gap-2 text-white/55 hover:text-white lg:inline-flex"><ArrowLeft size={13} aria-hidden /> Roster</Link>
        {categories.length > 0 && <p className="label-sm text-white/60">{categories.join("  ·  ")}</p>}
        <h1 className="display mt-5 text-[clamp(46px,6.4vw,104px)] uppercase leading-[.88] tracking-[-.01em]">{name}</h1>

        {stats.length > 0 && <dl className="mt-10 grid grid-cols-3 gap-x-6 gap-y-6 border-t border-white/15 pt-8 sm:grid-cols-4 lg:grid-cols-3">
          {stats.map((stat) => <div key={stat.label} className="min-w-0">
            <dt className="label-sm !text-[9px] text-white/50">{stat.label}</dt>
            <dd className="mt-2">
              <span className="serif block text-[21px] leading-none">{stat.value.split(" / ")[0]}</span>
              {stat.value.includes(" / ") && <span className="mt-1 block text-[10px] tracking-[.08em] text-white/45">{stat.value.split(" / ").slice(1).join(" / ")}</span>}
            </dd>
          </div>)}
        </dl>}

        <div className="mt-10 flex flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
          <a href={bookingHref} className="label flex flex-1 items-center justify-center gap-4 bg-white px-8 py-5 text-[var(--ink)] transition-colors hover:bg-white/85">Book {firstName} <ArrowRight size={15} aria-hidden /></a>
          {hasDigitals && <a href="#digitals" className="label flex flex-1 items-center justify-center border border-white/35 px-8 py-5 transition-colors hover:border-white">Digitals</a>}
        </div>
        {hasVideo && <a href="#video" className="label mt-6 flex w-fit items-center gap-3 text-white/80 hover:text-white">
          <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/60"><Play size={13} fill="currentColor" aria-hidden className="ml-0.5" /></span>
          Watch video
        </a>}
      </div>
    </div>
  </section>;
}
