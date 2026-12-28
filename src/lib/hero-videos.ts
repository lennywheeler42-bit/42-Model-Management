// The hero videos (public/media/hero), cut from the agency's own B-roll on Google
// Drive by scripts/media/hero-videos.py. Each has a wide cut and a tall one for
// phones, with its first frame as the poster. The files are cached for a year
// (next.config.ts): when one changes, bump the version here and in the script.
export const HERO_EDITS = ["home", "models", "women", "men", "teens", "commercial", "development", "studio"] as const;
export type HeroEdit = (typeof HERO_EDITS)[number];

const VERSION = "v1";

export function heroFiles(edit: HeroEdit) {
  const file = (shape: "wide" | "tall", type: "mp4" | "jpg") => `/media/hero/${edit}-${shape}-${VERSION}.${type}`;
  return { wide: file("wide", "mp4"), tall: file("tall", "mp4"), widePoster: file("wide", "jpg"), tallPoster: file("tall", "jpg") };
}

// A board's video, from its path: "men/commercial" → commercial, "women/curve" →
// women. Teens boards always keep the teens cut, whatever the sub-board. A board
// staff add later, with no cut of its own, gets the roster's.
export function boardHeroEdit(path: string): HeroEdit {
  const segments = path.split("/");
  const known = (name: string | undefined) => HERO_EDITS.find((edit) => edit === name && edit !== "home" && edit !== "studio");
  if (segments[0] === "teens") return "teens";
  return known(segments[segments.length - 1]) ?? known(segments[0]) ?? "models";
}
