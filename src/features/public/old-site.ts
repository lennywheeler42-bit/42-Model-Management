// Addresses of the agency's previous website (CDS), which Google and other sites
// still link to. Website → Redirects and published pages win over these.
const OLD_PAGES: Record<string, string> = {
  "/fashion": "/models",
  "/commercial": "/models",
  "/development": "/models",
  "/speciality-talent": "/models",
  "/42strong": "/models",
  "/search": "/models",
  "/favorites": "/models",
  "/teens": "/models/teens",
  "/contact": "/#contact",
  "/join-us": "/join",
};
const OLD_BOARDS = new Set(["fashion", "commercial", "development", "speciality-talent", "42strong", "teens"]);

export type OldSiteTarget = { to: string; permanent: boolean };

// The old profile address, /<board>/<first-last>, as its name part; null for any other path.
export function oldProfileName(path: string): string | null {
  const [board, name, ...rest] = path.toLowerCase().split("/").filter(Boolean);
  return board && name && !rest.length && OLD_BOARDS.has(board) ? name : null;
}

// Where an old address leads now. `slugs` are the public talent slugs (name plus a
// random suffix); a model who is no longer listed, or whose name is not unique,
// leads to the roster, and only for now, since they may be published later.
export function oldSiteTarget(path: string, slugs: string[] = []): OldSiteTarget | null {
  const normalized = `/${path.toLowerCase().split("/").filter(Boolean).join("/")}`;
  if (Object.hasOwn(OLD_PAGES, normalized)) return { to: OLD_PAGES[normalized], permanent: true };
  const name = oldProfileName(normalized);
  if (!name) return null;
  const matches = slugs.filter((slug) => slug.replace(/-[0-9a-f]{6}$/, "") === name);
  return matches.length === 1 ? { to: `/models/${matches[0]}`, permanent: true } : { to: "/models", permanent: false };
}
