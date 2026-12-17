// Portfolio curation: categories, quality flags and the editorial running order.
// Pure functions, shared by the dashboard's "Organize portfolio" tool and the
// public profile. Nothing here touches a photo's pixels: curation only decides
// which category a photo belongs to and where it sits.

// Stored in talent_photos.image_type (free text, already public through the media
// view since 034), so categories need no new column. "portfolio" means "not sorted yet".
export const PORTFOLIO_CATEGORIES = [
  { value: "beauty", label: "Beauty", hint: "Close-ups, skin, makeup, facial detail" },
  { value: "editorial", label: "Editorial", hint: "High-fashion, magazine-style" },
  { value: "commercial", label: "Commercial", hint: "Lifestyle, approachable, advertising" },
  { value: "full_body", label: "Full body", hint: "Clear view of proportions" },
  { value: "runway", label: "Runway", hint: "Shows and catwalk" },
  { value: "campaign", label: "Print & campaigns", hint: "Published work, brand campaigns" },
  { value: "digital", label: "Digitals", hint: "Natural, current, unretouched" },
] as const;

export type PortfolioCategory = (typeof PORTFOLIO_CATEGORIES)[number]["value"];

const CATEGORY_VALUES = new Set<string>(PORTFOLIO_CATEGORIES.map((item) => item.value));

// Older image types map onto the categories; anything else is unsorted.
const LEGACY: Record<string, PortfolioCategory> = { headshot: "beauty", polaroid: "digital", fullbody: "full_body", "full-body": "full_body", print: "campaign" };

export function categoryOf(imageType: string | null | undefined): PortfolioCategory | null {
  const value = (imageType ?? "").trim().toLowerCase();
  if (CATEGORY_VALUES.has(value)) return value as PortfolioCategory;
  return LEGACY[value] ?? null;
}

export function categoryLabel(imageType: string | null | undefined) {
  const category = categoryOf(imageType);
  return PORTFOLIO_CATEGORIES.find((item) => item.value === category)?.label ?? null;
}

export const QUALITY_FLAGS = {
  blurry: "Soft or blurry",
  low_resolution: "Low resolution",
  poor_exposure: "Too dark or too bright",
  duplicate: "Duplicate or near-duplicate",
  distracting: "Distracting crop or background",
} as const;

export type QualityFlag = keyof typeof QUALITY_FLAGS;

// Long side under this many pixels looks soft at full-screen size.
export const MIN_LONG_SIDE = 1400;

export function resolutionFlag(width: number | null | undefined, height: number | null | undefined): QualityFlag | null {
  if (!width || !height) return null;
  return Math.max(width, height) < MIN_LONG_SIDE ? "low_resolution" : null;
}

// Softness is relative: a low-key photo measures lower than a bright one. A photo
// is flagged when it is far softer than the rest of the same model's set.
export function softPhotos(sharpness: { id: string; sharpness: number | null }[]) {
  const values = sharpness.map((item) => item.sharpness).filter((value): value is number => value !== null).sort((a, b) => a - b);
  if (values.length < 4) return new Set<string>();
  const median = values[Math.floor(values.length / 2)];
  return new Set(sharpness.filter((item) => item.sharpness !== null && item.sharpness < median * 0.55).map((item) => item.id));
}

export type CuratedPhoto = {
  id: string;
  category: PortfolioCategory | null;
  // 1-10: sharpness, composition, expression, light, professional finish.
  score: number;
  flags: QualityFlag[];
  // Photos from the same shoot or look share a group; near-duplicates share one too.
  group: string | null;
  cover?: boolean;
};

// The opening of a luxury book, after the hero: beauty, full body, editorial,
// commercial, another strong fashion image. Then the rest for versatility, and
// digitals last.
const OPENING: (PortfolioCategory | "fashion")[] = ["beauty", "full_body", "editorial", "commercial", "fashion"];
const FASHION = new Set<PortfolioCategory | null>(["editorial", "campaign", "runway", "full_body", "beauty"]);

const penalised = (photo: CuratedPhoto) => photo.score - photo.flags.length * 1.5;

// Running order for a talent's portfolio. Deterministic: the same input always
// gives the same order, so the agent sees exactly what will be saved.
export function sequencePortfolio(photos: CuratedPhoto[], options: { coverId?: string | null } = {}): string[] {
  if (!photos.length) return [];
  const rank = (a: CuratedPhoto, b: CuratedPhoto) => penalised(b) - penalised(a) || photos.indexOf(a) - photos.indexOf(b);
  const digitals = photos.filter((photo) => photo.category === "digital").sort(rank);
  const pool = photos.filter((photo) => photo.category !== "digital").sort(rank);
  const order: CuratedPhoto[] = [];
  const take = (photo: CuratedPhoto | undefined) => {
    if (!photo) return;
    pool.splice(pool.indexOf(photo), 1);
    order.push(photo);
  };
  const last = () => order[order.length - 1];
  // Unlike the photo before it: another category and another shoot or look.
  const sameLook = (photo: CuratedPhoto) => Boolean(photo.group && photo.group === last()?.group);
  const varied = (photo: CuratedPhoto) => !last() || (!sameLook(photo) && photo.category !== last()!.category);

  // 1. The hero: the cover staff chose, else the strongest fashion image.
  const chosen = options.coverId ? pool.find((photo) => photo.id === options.coverId) : undefined;
  take(chosen ?? pool.find((photo) => FASHION.has(photo.category) && !photo.flags.length) ?? pool[0]);

  // 2-6. The opening sequence, each slot filled by the best varied photo for it.
  for (const slot of OPENING) {
    const fits = (photo: CuratedPhoto) => (slot === "fashion" ? FASHION.has(photo.category) : photo.category === slot);
    take(pool.find((photo) => fits(photo) && varied(photo)) ?? pool.find((photo) => fits(photo) && !sameLook(photo)));
  }

  // 7. Everything else, best first, never two of the same look side by side when
  // something else can go between them.
  while (pool.length) take(pool.find(varied) ?? pool.find((photo) => !sameLook(photo)) ?? pool[0]);

  // 8. Current digitals close the book.
  return [...order, ...digitals].map((photo) => photo.id);
}

// Pairs of photos that sit side by side in the order and look alike: what the
// agent should check before approving.
export function adjacentRepeats(order: string[], photos: CuratedPhoto[]) {
  const byId = new Map(photos.map((photo) => [photo.id, photo]));
  return order.slice(1).flatMap((id, index) => {
    const a = byId.get(order[index]);
    const b = byId.get(id);
    return a?.group && a.group === b?.group ? [[a.id, id] as const] : [];
  });
}
