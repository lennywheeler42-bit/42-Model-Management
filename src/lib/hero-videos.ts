// The hero videos (public/media/hero), cut from the agency's own B-roll on Google
// Drive by scripts/media/hero-videos.py. Each has a wide cut and a tall one for
// phones, with its first frame as the poster. The home page
// plays two, with sound and at 60 frames a second: "opening", then "home" (from the
// agency's finished productions), which also has a 1440p cut for large and sharp screens. The files are cached for a year
// (next.config.ts): when one changes, bump the version here and in the script.
export const HERO_EDITS = ["opening", "home", "models", "women", "men", "teens", "commercial", "development", "studio"] as const;
export type HeroEdit = (typeof HERO_EDITS)[number];

const VERSIONS: Partial<Record<HeroEdit, string>> = { home: "v3" };

export function heroFiles(edit: HeroEdit) {
  const file = (shape: "max" | "wide" | "tall", type: "mp4" | "jpg") => `/media/hero/${edit}-${shape}-${VERSIONS[edit] ?? "v1"}.${type}`;
  return { max: edit === "home" ? file("max", "mp4") : null, wide: file("wide", "mp4"), tall: file("tall", "mp4"), widePoster: file("wide", "jpg"), tallPoster: file("tall", "jpg") };
}

// A board's video, from its path: "men/commercial" → commercial, "women/curve" →
// women. Teens boards always keep the teens cut, whatever the sub-board. A board
// staff add later, with no cut of its own, gets the roster's.
export function boardHeroEdit(path: string): HeroEdit {
  const segments = path.split("/");
  const known = (name: string | undefined) => HERO_EDITS.find((edit) => edit === name && edit !== "opening" && edit !== "home" && edit !== "studio");
  if (segments[0] === "teens") return "teens";
  return known(segments[segments.length - 1]) ?? known(segments[0]) ?? "models";
}
