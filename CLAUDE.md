# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

This repo is a talent-agency system for 42 Model Management. It has two halves:

- a public website (`/`, `/models/...`)
- a staff dashboard (`/dashboard`)

Both run on Next.js 16 (App Router), React 19, Tailwind v4 and Supabase (Postgres + RLS, Auth, Storage).

Before starting work, read `docs/HANDOFF.md` (current state; everything is on `main`) and `docs/launch-checklist.md`. The product spec lives outside the repo: `../42_Agency_OS_Claude_Master_Prompt.md`.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on :3000; needs `.env.local` (see `.env.example`) |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | Type check. If `.next/types` holds stale errors, delete that folder |
| `npm run build` | Production build |
| `npm test` | All tests: `tests/rls/*.test.mjs` + `tests/acceptance/*.test.mjs` |
| `npm run test:rls` | RLS tests only |
| `npm run test:acceptance` | Acceptance tests only |
| `npm run test:unit` | Pure-logic unit tests (`tests/unit/*.test.mts`, Node type stripping; import `.ts` files by relative path, not `@/`) |
| `npm run test:e2e` | Playwright (desktop + mobile); uses local Chrome, starts `npm run dev`; `BASE_URL=…` targets a deployed site |

Running a subset of tests:

- One file: `node --test tests/rls/phases.test.mjs`
- One test by name: `node --test --test-name-pattern="board" tests/rls/phases.test.mjs`
- Pre-009 schema: `RLS_UPTO=8 npm run test:rls` replays migrations only up to 008. It is expected to fail, which demonstrates the old vulnerabilities.

Supabase commands (the CLI is linked to project `dvpockrupiovuxcenuiy`, which is **production**; by owner decision there is no staging project; see `docs/staging.md`):

| Command | What it does |
|---|---|
| `npx supabase db push --dry-run` | Preview pending migrations. Always run before a real push |
| `npx supabase db push` | Apply pending migrations |
| `npx supabase migration list --linked` | Show which migrations are applied remotely |

## Tests run against PGlite, not Supabase

Docker isn't available, so there is no local Supabase stack. Instead, `tests/rls/harness.mjs` does the following:

- Boots PGlite (in-memory Postgres in WASM).
- Installs stand-ins for Supabase's `auth` and `storage` schemas, the API roles and the default grants.
- Replays every file in `supabase/migrations` in order.

It exposes these helpers:

- `createDatabase({ upto })`
- `as(db, user, sql)`, `rowsAs(...)` and `rejects(...)`, which run SQL as a given role/JWT
- `addMember()` and `newUser()`
- fixed `ids` and `users`

Any schema or policy change needs a test here. The stubs approximate Supabase; they don't cover Storage API or PostgREST behaviour.

## Architecture

**The database is the security boundary.**

- Every query in the app runs under the caller's own session. The only exception is the public site, which uses the anonymous client.
- **The only service-role client** is `src/lib/supabase/admin.ts`, used solely by the GHL integration: the webhook routes and the sync engine `src/features/ghl/engine.ts` (see "Service role" below).
- Every table has RLS, with policies that call `has_permission('<key>')`.
- Checks are repeated in three layers, all reading the same matrix:
  1. RLS in the database.
  2. `requireApi(permission)` in `src/app/api/**` route handlers.
  3. `requirePage(permission)` in server pages.
- Hiding a navigation item (`src/features/dashboard/nav.ts`) is cosmetic only.

**Roles and permissions.**

- Authority comes only from `agency_members`. Its `user_id` is bound to `auth.uid()` by triggers, and binding requires a confirmed email.
- `profiles.role` and `profile_roles` are read-only mirrors that grant nothing.
- Permissions are data, stored in `permissions` and `role_permissions` (migration 011).
- `src/lib/agency-auth.ts` resolves user, membership and permissions once per request, cached through the `current_permissions()` RPC.
- `src/lib/permissions.ts` must list any new permission key.

**Column grants on `talent`.**

- `talent` is readable and writable only through explicitly granted columns: migration 012 for signed-in users, 017 for anon.
- A new column is invisible to the API until you grant it.
- Private fields (DOB, contact details) live in `talent_private_details`. The old copies still on `talent` are un-granted, pending a destructive contract migration.

**Public read path.**

- `src/features/public/queries.ts` uses `createPublicSupabaseClient()`, which is anonymous with no session.
- It reads only these `security_invoker` views: `public_boards_view`, `public_talents_view`, `public_talent_media_view`, `public_talent_portfolios_view` and `public_talent_skills_view`.
- Anon reads the underlying tables through anon-only policies on published rows, plus column grants.
- New public views must be `security_invoker`. A test asserts this.
- Hidden values (measurements when `show_measurements` is off, age unless `show_age`) are nulled in the views. Never filter or expose them through another route.
- A talent's location is not on the website at all (migration 045, owner 2026-11-17): `public_talents_view.location` is always null, anon cannot read `talent.location`, and the public code neither shows nor searches it. Staff still see it; packages (talent with a photo) and comp cards still carry it.

**Talent publication.**

- A talent is public when it is `publication_status = 'published'`, has `show_on_website`, isn't archived, and has at least one photo on the website (migration 042, owner 2026-11-17: no photo, no place on the website). The anonymous `talent` policy and `public_talents_view` both require it (`talent_has_website_photo()`), so every public read follows. The dashboard marks such a talent "No photo" in red (`src/features/talent/website.ts`); Dashboard → Talent → Website check lists everyone's status and can show everyone who has photos (`/api/dashboard/talents/[id]/website`).
- For board pages, the talent must also be assigned to a board that is public. A board is public when it and all its parents are active, published and not internal.
- A trigger enforces the `talent.publish` and `talent.archive` permissions and writes the audit events.
- `/models/[...path]` resolves either a board path (`/models/teens/boys`, the chain of `path_segment` values) or a talent slug.

**Media.**

- Talent photos live in the private `model-photos` bucket (migration 036) at `<talent id>/originals|thumbnails|cropped/<file>`; rows from before it, and portal digitals, stay in `talent-private`. `talent_photos.storage_bucket` says which, so never hard-code a bucket for an original (`src/features/media/urls.ts`, `library.ts`).
- Originals are never altered. The crop tool (`PhotoCropDialog`, `.../media/[photoId]/crop`) writes a separate file; `crop` holds the frame as fractions of the upright original (`src/features/media/crop.ts`). It can also flip the photo left to right (`crop.flipped`, applied after the cut); the "full" shape flips without cropping.
- "Show on website" writes a web-sized JPEG (the crop if there is one) into `talent-public` and records `public_storage_path`. Withdrawing removes the copy. The copy follows `webCopyPlan` (`src/features/media/copies.ts`; owner 2026-12-18, soft photos on the website): long edge at most 2400 px, a smaller photo enlarged on the server (Lanczos) to at least 1800 px, a light unsharp mask a little stronger the more it was enlarged, JPEG quality 90. Only the copy is sharpened; originals are never touched.
- **Image resizing is Supabase's, not Vercel's** (owner's site, 2026-12-19): `next/image` uses the custom loader `src/lib/image-loader.ts`, which sends public Supabase photos to `/storage/v1/render/image/public/...` (width capped at 2500, never enlarged) and serves the site's own `/media` and `/brand` files as they are. Vercel's Hobby image-optimisation allowance ran out after the HD pass and new photos answered 402; do not switch back to Vercel's optimiser.
- Website copies made from the stored photo are named `<photo id>-<time in ms>-v2.jpg` (older ones without `-v2`; `isWebCopyPath`, `isCurrentWebCopyPath`). The first CDS import published WebForFashion's resized files (about 950 px, `<photo id>-cds-<media id>.jpg`) before the originals arrived; "6. Update website photos" in Dashboard → CDS Import (`src/features/media/refresh.ts`, `/api/dashboard/cds/website-photos`) remakes every copy not made with the current settings, from the originals. Bump `WEB_COPY_VERSION` when the settings change. It never changes which photos are on the website.
- A change to a photo's crop or website copy saves only if that value is unchanged since it was loaded (409 otherwise; the loser removes its own files), then `sweepCopies()` clears every other `<photo id>-…` copy, so a withdrawn photo leaves nothing reachable in the public bucket. New code that writes these copies must do the same. Making a photo the profile picture (`.../media/featured`) also puts it on the website, without asking (owner, 2026-12-29); a photo a talent sent must be approved first.
- The comp card's text (name, line under it, stats, contact lines) can be typed over in the editor (`design.text`, `cardText` in `layout.ts`); stats still print only if the talent allows them. The line under the name and the contact lines default to one setting for every card (migration 046, `comp_card_settings.subtitle` / `contact_lines`; owner's values: "42modelmanagement.com", "lenny@42modelmanagement.com" and "214-463-9970"), saved from the editor by staff with settings.manage. A talent's location is never the default line. The logo and the line under it are one setting for every card (migration 043: `comp_card_settings`, public `brand-assets` bucket, `settings.manage`), uploaded by drag and drop and re-encoded as PNG on the server (`src/features/compcard/brand.ts`, `/api/dashboard/comp-card/logo`).
- **Portfolio curation** (`src/features/media/portfolio.ts`, `review.ts`, `PortfolioCurator.tsx`, `/api/dashboard/talents/[id]/media/review`): a photo's category (beauty, editorial, commercial, full_body, runway, campaign, digital) is stored in `talent_photos.image_type` ("portfolio" = unsorted; old types map through `categoryOf`). "Organize portfolio" on the Media tab reviews photos in batches of 10: measured checks on the original (size, Laplacian sharpness compared with the model's own set, exposure) plus, when `ANTHROPIC_API_KEY` is set, Claude's category, strength, issues and look-alikes. It proposes the running order (`sequencePortfolio`: hero, beauty, full body, editorial, commercial, another fashion image, the rest without two of the same look side by side, digitals last); the agent edits and approves, and only category, order, cover and website visibility are saved. Photos are never edited, retouched or generated. The public profile shows the cover whole beside the stats and booking button, then the book in display order at each photo's own shape (`justifiedRows`), with a category filter.
- Comp cards pick from the whole gallery and use the crop if there is one; photos a talent sent that are in review or rejected are left out (`src/features/compcard/build.ts`).
- The comp card editor is drag and drop: layouts, themes and frames are in `src/features/compcard/layout.ts`, shared by the preview and the PDF. Each frame stores the photo, zoom and center, as the crop tool does (`frameToCrop`), so the server cuts the same region the editor shows. Keep the editor's thumbnail the same image the server prints (crop, then website copy, then original). Otherwise the framing drifts.
- Documents live in `talent-documents` and are downloaded only through 60-second signed URLs, which are audited.
- Team profile photos live in the public `team-avatars` bucket at `<auth user id>/…` (migration 027); the URL is kept in the user's own Auth metadata as `profile_photo_url` (`src/features/team/photo.ts`).

**Hero videos** (owner, 2026-12-29: every page opens with video, cut from the agency's own Drive footage: B-roll, except home). `scripts/media/hero-videos.py` holds the edit lists and writes `public/media/hero/<edit>-wide|tall-<version>.mp4` plus posters; `src/lib/hero-videos.ts` maps boards to edits; `HeroVideo` plays them (muted, starts and loops by itself for everyone, reduced motion included, and has no pause button, both by owner decision). The home film (owner, 2026-12-30) is cut from the finished films in Drive "Production Videos" (never its interviews or boxing): Unapologetic, City Of Her, Beauty, in colour, made 60 fps by the script (`smooth`, needs opencv-python), plus a 1440p `home-max` for large or high-density screens. Since later that day it plays second: "opening" (the owner's three WhatsApp videos, whole; only 480p copies were supplied) comes first (`HeroVideo` `edit` + `then`). Both have sound, which starts off because browsers refuse to start a video with sound; the visitor turns it on with "Play sound". Files are cached for a year, so bump the version in both places when one changes. Model profiles use the "studio" cut, which has no people in it; teens boards always use the "teens" cut, which shows groups only. A CMS page whose first block is a hero with no image gets a video too.

**Team accounts.** A temporary password set in Settings → Team access creates the account through the public sign-up API (`src/features/team/accounts.ts`), never the service role. The teammate confirms their email; `must_change_password` in their metadata sends them to `/login/reset` until they choose their own.

**Staff email domain** (owner, 2026-12-30; migration 048). Staff access works only for accounts with a confirmed `@42modelmanagement.com` email, the owner included. `current_agency_role()` checks the Auth account's own email, and `agency_members` refuses other addresses for staff roles. `src/lib/staff-email.ts` repeats it in the app for clear messages. Talent portal logins keep their own emails.

**Two-step sign-in** (owner/administrator, `mfaRequiredRoles()`): accepted as an authenticator code (aal2), a Google sign-in within 30 days, or an emailed code (migration 028, `/api/auth/email-code`). The emailed code is a Supabase email OTP sign-in, so on its own it would bypass the password: it only counts when `start_email_mfa()` ran in a password session and `complete_email_mfa(nonce)` gets the nonce from that browser's httpOnly cookie. The Supabase "Magic link or OTP" email template must include `{{ .Token }}`.

**Audit.**

- `audit_logs` is written only by database triggers and by the `write_audit()` function (`writeAudit()` in `src/lib/api.ts`).
- For sensitive modules (legal, banking, medical), triggers log changes **without values**. App-level audits log field names, not values.

**Dashboard pattern.**

- Server pages load data per request.
- Client components post to `/api/dashboard/*` using `useMutation()` (`src/lib/use-mutation.ts`), which toasts and then calls `router.refresh()`.
- Route handlers validate input with Zod and return errors through `databaseError()`, which logs server-side and returns a generic message.
- The 16 per-talent tabs are driven by one registry:
  - `src/features/talent/modules.ts`: table, view/edit permission and Zod schema per module, served by `api/dashboard/talents/[id]/records/[module]`.
  - `src/features/talent/fields.ts`: forms and table columns.
- To add a module, extend both registries rather than writing new routes.

**Spec → schema names.** The existing tables were kept rather than duplicated:

| Spec name | Table in this repo |
|---|---|
| `talents` | `talent` |
| `talent_boards` | `talent_board_assignments` |
| `talent_images` | `talent_photos` |
| `talent_financial` | `talent_banking` |
| `documents` | `talent_documents` |
| `talent_measurement_history` | `talent_measurements` |

## Conventions and gotchas

- **Next 16 proxy.** `middleware.ts` is replaced by `src/proxy.ts`, which must sit next to `src/app`. It refreshes the session and gates `/dashboard`, `/preview` and `/login`.
- **Migrations.** Use numbered files (`NNN_name.sql`), additive and idempotent (expand/contract). Never edit production tables by hand.
  - Destructive changes (dropping columns or data) need a backup and explicit owner approval first.
  - The advisor-clean pattern:
    - Trigger functions get no EXECUTE for API roles.
    - `security definer` helpers set `search_path`.
    - Anon can't call role helpers.
- **Generated security tests.** `tests/rls/hardening.test.mjs` fails when a new table lacks RLS, a view is not `security_invoker`, a SECURITY DEFINER function lacks `search_path`, or anon gains any read/write/function access not on its allow-list. Update the allow-list only after a deliberate review.
- **Public data caching.** Public reads go through `publicCache()` (`features/public/cache.ts`); every dashboard mutation route must call `refreshPublicSite()`. Never use `dynamic = "force-dynamic"` on public pages (it bypasses the cache); use `connection()`.
- **Service role.** Only `src/lib/supabase/admin.ts`, imported by the GHL webhook route and `src/features/ghl/engine.ts`. The engine may be imported only by authenticated entry points: webhook secret, `CRON_SECRET`, or `requireApi("integrations.manage")`. `tests/unit/boundaries.test.mts` enforces both rules.
- **GHL sync** (`docs/ghl-sync.md`, migration 026):
  - GHL is the CRM; `ghl_*` tables mirror it, and `ghl_contacts.talent_id` (unique) is the one-talent-per-contact link.
  - Mappings (pipeline purpose, stage status, field target and ownership) are data, edited in Dashboard → GHL Sync. Never hard-code pipeline or stage names in code.
  - The sync follows only pipelines with `watched` set (migrations 035, 037; owner's choice is Onboarded/Active Models). With none watched it follows nobody; it must never fall back to every contact (`inWatchedScope`).
  - Stats come from GHL first, and what one source lacks comes from the other (owner, 2026-11-03): stat fields are `ghl_only` and GHL snapshots are `is_official`, so they outrank CDS snapshots wherever stats are shown. A blank GHL value never erases one. Anything that reads the latest measurement must order by `is_official`, `measured_on`, then `created_at`, newest first.
  - "Retry failed" queues each failed record once and closes its stopped rows (`retryPlan`, `src/features/ghl/queue.ts`); never re-open `dead` rows directly, the one-open-job index refuses it.
  - `GHL_API_TOKEN` is read only by `src/features/ghl/client.ts`.
  - `talent.crm_status` / `crm_programs` are separate from publication; the public site never reads them.
- **Shell heredocs on this machine can drop or double backslashes.** Write files that contain backslashes (regexes, SQL `E'\n'` escapes) with the editor tools, not bash heredocs or inline Python.
- **Tailwind v4.** Numeric weights (`font-600`, `font-800`) only work because `globals.css` defines `--font-weight-*` tokens.
  - Base styles must stay in `@layer base`, or they override utilities.
  - Arbitrary `calc()` needs underscores: `w-[calc(100%_-_32px)]`.
- **Layout overflow.**
  - An `sr-only` element inside an `overflow-x-auto` container needs a `relative` ancestor, or it widens the page on mobile.
  - Grid children need `min-w-0`.
- **Secrets.** `src/lib/env.ts` refuses a secret key in `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. `SUPABASE_SECRET_KEY` is read only by `src/lib/supabase/admin.ts`. `NEXT_PUBLIC_SITE_URL` is always read through `siteOrigin()` (`src/lib/site.ts`); a raw `new URL()` on it broke Vercel builds once. `.env*` files are gitignored, except `.env.example`.
- **Contact email and branding.** The contact email is `CONTACT_EMAIL` in `src/lib/site.ts`. The brand name is "42 Model Management" (not "Agency OS").
- **Domain and search engines** (2026-12-31): the site is www.42modelmanagement.com. `siteOrigin()` turns any `*.vercel.app` value into it, so canonicals, the sitemap and emailed links never carry the Vercel address. Old-website links (`/fashion`, `/contact`, `/<board>/<name>`) are sent on by `src/features/public/old-site.ts`, after CMS pages and Website → Redirects. The 32-character `.txt` file in `public/` is the IndexNow key (public by design); keep it, Bing and others check it.
- **CDS import** (migration 029, `src/features/cds/`, `scripts/cds/`): CDS (go.cdsglobal.com) and its media module WebForFashion are read in the owner's own browser session by `scripts/cds/read-*.js`, run in windows opened from Dashboard → CDS Import, which receives the data by `postMessage` (only that page has COOP `same-origin-allow-popups`). Data lands in `cds_*` staging tables under the owner's session; "Add new talents" links existing talents (unchanged) or creates drafts. No credentials or cookies leave the browser; banking, legal, medical and notes are never read. Photo copy (`src/features/cds/photos.ts`, `/api/dashboard/cds/photos`, `window.__cdsMode = "photos"`): the WebForFashion window hands signed links to the originals (`urls._default` from the gallery's load-more call, valid about 4 days; `data-src-big` on the page is a resized copy of at most about 950 px, which the server refuses) to the dashboard; the server fetches only the CDS S3 bucket (`isCdsMediaUrl`) and stores the file unchanged in model-photos with a thumbnail. Every photo and digital is copied (`selectPhotos`; owner, 2026-11-03), privately: no public copies are made, and a cover, portfolios or a Digitals book are created only if missing, so nothing staff arranged changes and the website is untouched. Re-runs copy only what is missing, keyed by WebForFashion media id. "5. Verify photos" (`src/features/cds/verify.ts`) checks each file against the list. Only active models are migrated (owner, 2026-11-03): a record in WebForFashion's Archives (`window.__cdsArchive = true`) counts only if it is an active talent's own, on a shared email or phone plus first name (`formerTalentMatch`); any other is skipped and gets no profile. Don't navigate the dashboard tab during a run: it severs `window.opener`.
- **Package emails** (migration 042, `src/features/packages/email.ts`): a package is emailed from its page, or from an agency's page (`/dashboard/packages/send?agency=`). It goes either to agencies or to custom addresses typed by hand; packages have no client or contact (owner, 2026-12-02; `packages.company_id`, `packages.contact_id` and `package_emails.contact_id` are left over and no longer written). An agency's address is its own email, or its primary contact's if it has none (`agencyAddresses`). The dashboard says "Agencies" for what the code, URLs and tables call companies. Every recipient gets a link of their own (`package_emails`, hashed like the package's link, with its own expiry, views and revocation); `get_shared_package` accepts either kind. Staff write the subject and message in plain words, never placeholders (owner, 2026-11-17); the greeting with the agency's name ("Hello," for a custom address), their link, the end date, the sender's name and, when the site sends, a note that the no-reply address is not read and to email the contact address are added by `composeText`/`composeHtml`. The saved wording (`email_templates`) keeps one hidden marker, the package title in the subject, which the form shows written out (`subjectFor`/`subjectToTemplate`). Replies go to the site's contact email (Reply-To). Up to 20 recipients a send, each with a message of their own. In a package, a talent with no website photo is listed by name and stats only: no location, gender or profile link. Mail goes out through the agency's Hostinger mailbox (`src/lib/mailer.ts`, the only reader of `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`); until those are set in Vercel the dashboard opens the message in the staff member's own email app (`mailto:`), with the same private link.
- **Message drafts** (migration 047, owner 2026-12-02): a package's message and its email are kept as staff type (`useDraft`, `src/features/packages/use-draft.ts`, `PUT /api/dashboard/drafts`), so they survive signing out or closing the browser. `message_drafts` rows are private to the person who wrote them, even from the owner. A draft never changes the package: its link may already be shared, so only "Save package" does. Text the server has not confirmed waits in `localStorage` until it is.
- **Agencies from CSV** (`src/features/operations/agency-import.ts`, `/dashboard/companies/import`): the browser reads the file (`papaparse`), staff match each column, and the page sends batches of 200. Nothing saved is overwritten: an agency already there (same name, not in another city) is skipped or only its blanks are filled, so a file can be imported twice.
- **A picture for each board** (migration 049, owner 2026-12-31): `talent_board_assignments.photo_id` is the photo one board shows for a talent, set in the Media tab (`BoardPhotos`, `.../media/board-photo`, `set_board_photo()`, needs `media.manage`). `public_talents_view.boards[].image_path` carries it only while the photo is on the website; otherwise, and on the home page, `/models` without a board filter and the profile, the profile picture shows (`cardPhoto`).
- **Choosing photos** (Media tab, owner 2026-12-31): staff tick photos (Shift for a range) and show or hide them on the website together (`src/features/media/selection.ts`). It calls the single-photo route three at a time; photos that fail stay ticked.
- **Photo uploads** run six at a time (`runAll` in `src/features/media/upload.ts`, `p-limit`), with retries. The browser picks the photo's id and `display_order`, so a repeated request records it once and the gallery keeps the order the files were chosen in. "Show all on website" makes three copies at a time.
- **Talent memberships** (migration 031, `docs/mobile-roadmap.md`): `has_entitlement('portal.full')` is in the talent write policies; `billing_settings.require_subscription` (off by default) turns the gate on. Staff grant free access ('manual' rows) in Dashboard → Memberships; `requireEntitledPortal()` / `requireEntitledPortalApi()` send talent to `/portal/subscribe`. Stripe is not connected: its webhook will need a server-side writer for 'stripe' rows (an owner decision on the service-role boundary).
- **Git.** The owner has authorised pushing directly to `main` (Vercel deploys from it) and running `supabase db push`.
