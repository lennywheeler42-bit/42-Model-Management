import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { TalentCard } from "@/components/TalentCard";
import { embedUrl } from "@/features/media/video";
import { CONTACT_EMAIL } from "@/lib/site";
import { PhotoGallery, ViewAllButton } from "./profile/PhotoGallery";
import { ProfileHero } from "./profile/ProfileHero";
import { ProfileTabs } from "./profile/ProfileTabs";
import type { ProfileImage, PublicProfile, TalentCardData } from "./types";

// Public talent profile, laid out like a luxury agency book:
// 1. the cover photograph, whole, beside the name, measurements and booking;
// 2. the portfolio in the running order staff approved, every photo at its own
//    shape, with a filter by category when there are several;
// 3. video, digitals, details and booking.
// Rendered for live profiles and for staff previews, so a preview shows exactly
// what publishing will show. Sections with no content are left out; only
// verified information is shown and nothing is invented.
export function ProfileView({ talent, related = [], backHref = "/models" }: { talent: PublicProfile; related?: TalentCardData[]; backHref?: string }) {
  // Digitals are captioned by their alt text when staff set a short one (e.g. "Front", "3/4").
  const caption = (image: ProfileImage) => (image.alt && !image.alt.includes("42 Model Management") && !image.alt.includes(talent.name) && image.alt.length <= 24 ? image.alt : null);
  const books = talent.portfolios.filter((portfolio) => portfolio.kind === "portfolio");
  // Portfolio: the gallery, or the first book when there is no gallery. Books hold
  // only photos that are already in the gallery, so with a gallery they are not shown
  // again: every photo appears once on the page.
  const portfolio = talent.gallery.length ? talent.gallery : books[0]?.images ?? [];
  // The cover fills the first screen, so it is shown nowhere else on the page (the
  // full-screen viewer of the portfolio still opens on every photo).
  const shown = new Set([talent.image, ...portfolio.map((image) => image.src)]);
  // Digitals: every digitals book, then loose digitals, each photo once and never
  // one already in the portfolio.
  const digitals = talent.portfolios.filter((item) => item.kind === "digitals").flatMap((item) => item.images)
    .filter((image, index, all) => !shown.has(image.src) && all.findIndex((other) => other.src === image.src) === index);
  digitals.forEach((image) => shown.add(image.src));
  // Further books show only photos not already on the page.
  const moreBooks = (talent.gallery.length ? books : books.slice(1))
    .map((book) => ({ ...book, images: book.images.filter((image) => !shown.has(image.src)) }))
    .filter((book) => book.images.length);
  const cover = { src: talent.image, alt: talent.imageAlt };
  const book = portfolio.filter((image) => image.src !== talent.image);
  const categories = talent.boards.map((board) => board.name.split(" / ").pop() as string).filter((name, index, all) => all.indexOf(name) === index).slice(0, 3);
  const firstName = talent.firstName || talent.name;
  const bookingHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Booking enquiry: ${talent.name}`)}`;
  const hasDetails = Boolean(talent.bio) || talent.skills.length > 0;

  const tabs = [
    book.length ? { id: "portfolio", label: "Portfolio" } : null,
    talent.videos.length ? { id: "video", label: "Video" } : null,
    digitals.length ? { id: "digitals", label: "Digitals" } : null,
    hasDetails ? { id: "details", label: "Details" } : null,
    { id: "book", label: "Book" },
  ].filter((tab): tab is { id: string; label: string } => Boolean(tab));

  return <>
    <ProfileHero cover={cover} name={talent.name} categories={categories} stats={talent.stats} bookingHref={bookingHref} firstName={firstName}
      hasDigitals={digitals.length > 0} hasVideo={talent.videos.length > 0} backHref={backHref} />
    <ProfileTabs tabs={tabs} />

    {book.length > 0 && <Section id="portfolio" title="Portfolio" action={<ViewAllButton gallery="portfolio" label="Full screen" />}>
      <PhotoGallery id="portfolio" photos={book} label={`${talent.name} portfolio`} filterable />
    </Section>}

    {moreBooks.map((item) => <Section key={item.id} id={`book-${item.id}`} title={item.name} action={<ViewAllButton gallery={`book-${item.id}`} label="Full screen" />}>
      <PhotoGallery id={`book-${item.id}`} photos={item.images} label={`${talent.name}: ${item.name}`} />
    </Section>)}

    {talent.videos.length > 0 && <Section id="video" title="Video" tone="dark">
      <div className={`grid gap-6 ${talent.videos.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {talent.videos.map((video) => {
          const embed = video.externalId ? embedUrl(video.provider, video.externalId) : null;
          return <div key={video.id} className="relative aspect-video overflow-hidden bg-black">
            {embed
              ? <iframe src={embed} title={video.title || `${talent.name} video`} loading="lazy" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen className="absolute inset-0 h-full w-full border-0" />
              : video.src && <video src={video.src} controls preload="metadata" playsInline className="absolute inset-0 h-full w-full object-contain" aria-label={video.title || `${talent.name} video`} />}
          </div>;
        })}
      </div>
    </Section>}

    {digitals.length > 0 && <Section id="digitals" title="Digitals" note="Natural, current and unretouched." action={<ViewAllButton gallery="digitals" label="Full screen" />}>
      <PhotoGallery id="digitals" variant="digitals" photos={digitals.map((image) => ({ ...image, caption: caption(image) }))} label={`${talent.name} digitals`} />
    </Section>}

    {hasDetails && <Section id="details" title="Details">
      {talent.bio && <p className="serif max-w-2xl text-[19px] leading-[1.55] text-[var(--ink)]/85">{talent.bio}</p>}
      {talent.skills.length > 0 && <ul className={`${talent.bio ? "mt-10" : ""} flex flex-wrap gap-2`} aria-label="Skills">{talent.skills.map((skill) => <li key={`${skill.category}-${skill.skill}`} className="label-sm border border-[var(--line)] px-3 py-2 !text-[9px]">
        {skill.skill}{skill.level ? <span className="ml-2 text-[var(--muted)]">{skill.level}</span> : null}
      </li>)}</ul>}
    </Section>}

    <section id="book" className="scroll-mt-16 bg-[#0b0b0a] text-white">
      <div className="container flex flex-col items-stretch gap-8 py-16 sm:py-24 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="label-sm text-white/55">Bookings</p>
          <p className="display mt-4 text-[clamp(34px,5vw,64px)] uppercase leading-none">{talent.name}</p>
          <p className="serif mt-4 text-[17px] text-white/60">Represented by 42 Model Management.</p>
        </div>
        <a href={bookingHref} className="label flex items-center justify-center gap-4 bg-white px-12 py-5 text-[var(--ink)] transition-colors hover:bg-white/85">Book {firstName} <ArrowRight size={15} aria-hidden /></a>
      </div>
    </section>

    {related.length > 0 && <section className="bg-[var(--cream)] py-16 sm:py-24"><div className="container">
      <div className="mb-10 flex items-end justify-between gap-6 border-b border-[var(--line)] pb-5">
        <h2 className="label">You may also like</h2>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-10 md:grid-cols-3 lg:grid-cols-6 md:gap-x-5">{related.map((item, index) => <TalentCard key={item.id} talent={item} index={index} />)}</div>
    </div></section>}
  </>;
}

// A titled section: a quiet heading line above full-width content, so the photos
// get the whole width of the page.
function Section({ id, title, note, action, tone = "light", children }: { id: string; title: string; note?: string; action?: ReactNode; tone?: "light" | "dark"; children: ReactNode }) {
  const dark = tone === "dark";
  return <section id={id} className={`scroll-mt-16 ${dark ? "bg-[#0b0b0a] text-white" : ""}`}>
    <div className="container py-14 sm:py-20">
      <div className={`mb-10 flex items-end justify-between gap-6 border-b pb-5 sm:mb-12 ${dark ? "border-white/15" : "border-[var(--line)]"}`}>
        <div>
          <h2 className="label !text-[13px] !tracking-[.28em]">{title}</h2>
          {note && <p className={`serif mt-3 text-[16px] ${dark ? "text-white/60" : "text-[var(--muted)]"}`}>{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </div>
  </section>;
}
