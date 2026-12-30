# Project handoff — 42 Model Management

_Last verified: 2026-11-17._

This is the single place to pick the project up. Detail lives in:
- `ROADMAP.md`: phases and production-readiness criteria
- `launch-checklist.md`: release steps
- `qa-report.md`
- `architecture.md`
- `database.md`
- `permissions.md`
- `security-review.md`
- `operations.md`
- `ghl-integration.md` (Join Us applications)
- `ghl-sync.md` (full GHL ↔ dashboard sync: mapping, status, photos, conflicts)
- `mobile-roadmap.md` (talent mobile portal and paid entitlements, planned)
- `staging.md`: the single-project release process

The spec (`42_Agency_OS_Claude_Master_Prompt.md`) lives outside the repo.

## 1. Status at a glance

| Item | State |
|---|---|
| Roadmap phases | **0–17 built and live.** Everything is on `main` (tag `v1.0.0-rc.1` marks the Phase 17 release candidate) |
| Supabase | One project only (owner decision): `dvpockrupiovuxcenuiy`. **Migrations 001–049 applied** (049 = a picture of its own for each board a talent is on; 048 = staff access only for the agency's own email domain; 047 = private drafts of package messages; 046 = default line under the name and contact lines on every comp card; 045 = no talent's location on the website: the public view returns none and anon cannot read the column; 044 = every active talent with no board placed on one, from its CDS board, CDS portfolios or gender; 7 with nothing to go by left for staff; 043 = comp card logo and the line under it; 042 = no photo, no place on the website, and emailed packages; 041 = former talents staged from WebForFashion's Archives skipped and cleared; 040 = blank stats filled from the other source; 039 = two drafts' stats corrected from inches to cm; 038 = two GHL contacts moved to the matching CDS records; 037 = the sync watches the one pipeline the owner chose; 036 = model-photos library; 035 = GHL watched pipelines; 031 = talent memberships; 032 = auth.uid() evaluated once per query in 8 policies; 033 = GHL queueing without duplicate-key errors; 034 = photo type in the public media view, so digitals have their own section) (026 = GHL sync, first production sync verified 2026-10-01; 027 = team profile photos; 028 = emailed sign-in codes; 029 = CDS import staging; 030 = "cds" source for measurements and photos) |
| GitHub | `lennywheeler42-bit/42-Model-Management`. Work goes straight to `main`. The old `release/phases-11-17` branch is fully merged and no longer used |
| Hosting | Vercel (team `model-luxe-media`) builds `main`. Live at `https://42-model-management-kappa.vercel.app` until the custom domain is attached |
| Tests | `npm test`: 388 database and acceptance tests, `npm run test:unit`: 129, all green on 2026-11-17. Browser tests (desktop + mobile), axe WCAG AA and Lighthouse: see the last run in `qa-report.md` |
| Join Us | Stays on GoHighLevel (`https://funnel.modelluxemedia.com/registration-form`). Submissions flow in via webhook and import script |
| Email sender | Mail for 42modelmanagement.com and modelluxemedia.com is hosted at Hostinger (checked 2026-11-17), not GHL. Sign-in emails: `no-reply@42modelmanagement.com` through `smtp.hostinger.com:465`, set as custom SMTP in Supabase. Package emails: the same server, once `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and `SMTP_PASSWORD` are set in Vercel (owner action, not done yet); until then they open in the staff member's own email app |

## 2. What each phase delivered

| Phase | Delivered | Migration |
|---|---|---|
| 0–8 | Audit, security fix, permissions, dashboard, talent, boards, profile modules, media, sensitive modules, public site | 009–018 |
| 9 Release foundation | CI, Playwright, error logging and alerts, password reset, sign-in audit, contract step for old private columns, security headers, 404/error pages, seed, operations runbook | 019 |
| 10 Public search | URL-driven roster filters (leak-proof), pagination, cached public reads with instant invalidation | — |
| 11 Applications (GHL) | Webhook and import script, review queue, convert to draft talent (with photos), duplicates, retention | 020 |
| 12 CMS | Pages with published revisions, blocks (hero, text, image, video, CTA, talent/board grids, contact, sanitised HTML/CSS), navigation, settings, redirects, media library, preview; legal page drafts; brand palette; settings-driven home page | 021 |
| 13 Operations | Companies, contacts, bookings with double-booking warnings, calendar, tasks, finance (fees separate, CSV), `.ics` export | 022 |
| 14 Packages | Client packages with hashed, expiring, revocable links; PDF comp cards; roster CSV | 023 |
| 15 Talent portal | Magic-link portal: profile, change requests, digitals, availability, bookings, shared documents; staff review queue | 024 |
| 16 Security | Schema-wide generated security tests, anon grant cleanup, CSP, MFA for owner/admin, permission-matrix editor, data-subject export/erase | 025 |
| 17 QA | Contrast fixes, heading order, canonical URLs, QA report, launch checklist, RC tag | — |
| 18 GHL sync | Mirror of all GHL contacts, opportunities, pipelines, stages and fields; configurable status mapping; one talent per GHL contact; program tags ("Model Expo", "Talent Recruitment"); photo import; webhooks, queue and hourly reconciliation; conflicts; optional write-back; GHL Sync dashboard and CRM tab | 026 |
| 20 CDS import | Dashboard → CDS Import reads talents from CDS and their boards, stats, portfolios and photo list from WebForFashion in the owner's browser (no downloads), stages them (029), and adds talents not yet in the dashboard as drafts; CDS portfolios map to website boards (missing boards created unpublished). On Pro: photos copied (portfolios, digitals, starred cover; resized), profile pictures and portfolios set; roster reads "City · Gender · Age" / Location TBA | 029–030 |
| 21 Memberships | Talent must subscribe to use the portal once the owner turns it on (Dashboard → Memberships); enforced in RLS via `has_entitlement()`; staff grant free access; Membership page in the portal. Stripe checkout and webhook not connected yet | 031 |
| 22 Photo library | Central private `model-photos` bucket (`<talent id>/originals\|thumbnails\|cropped`). Full CDS library copied server to server, unchanged, with thumbnails, retries and a file-by-file "Verify photos" check; crop and reposition tool (originals never altered); gallery filters and paging for large books; comp cards pick from the whole gallery and use crops. Imports stay private and do not change the website. Verified 2026-11-03: 3,494 of 3,494 CDS photos accounted for (3,218 unique originals, 276 byte-identical copies), 0 failed, missing or on the wrong talent. Website copies made by the first import were still the old 950 px versions; "6. Update website photos" in Dashboard → CDS Import (2026-11-10) remakes them from the originals at up to 2400 px, without changing which photos are on the website. Only active models are migrated (owner, 2026-11-03): WebForFashion's Archives list stays out, except 66 photos of three pipeline models whose only record there was archived, bringing the total to 3,560 listed. Also live since 2026-11-03: the home page film hero (the same 360p Vimeo file as 42modelmanagement.com, so soft on large screens until a higher-resolution link is supplied) and the official 42 logo across the site, dashboard, portal and comp cards | 036 |
| 23 Comp card editor | Drag-and-drop editor in the manner of CDS (2026-11-10): pick a front layout (one photo, full bleed, two photos), a back layout (four, one large and two small, six, two, one) and a theme (white, ivory, black); drag photos from the gallery onto a frame (or tap a photo, then a frame), drag inside a frame to move it, scroll or slider to zoom, drag a frame's handle onto another to swap. The 42 / FORTY TWO logo with "Model Management" prints on both sides. The PDF is cut from the same frame data as the preview (`src/features/compcard/layout.ts`). Each talent's last design is remembered in that browser only, not in the database. Not yet compared side by side with CDS's own editor: Claude in Chrome was not connected | — |
| 24 Package emails, website check, comp card text and logo | (2026-11-17) Packages are emailed from the package page or from Contacts and Companies, with an editable template and a private link per recipient (views counted and stoppable per person). A talent with no photo on the website is not shown on the website at all, shows "No photo" in red in the roster, and appears in a package by name and stats only. Dashboard → Talent → Website check lists every active talent's website status and has one action to show everyone who has photos (photos, portfolios, then the profile; minors without recorded guardian consent are left out unless ticked). Comp card text (name, line under it, stats, contact lines) can be typed over per card; the logo can be replaced for every card by drag and drop | 042–043 |
| 25 Agencies | (2026-12-02) "Companies" is called "Agencies" everywhere in the dashboard (tables and URLs keep their names). Packages no longer have a client or contact: they are emailed either to agencies, picked by name, or to custom email addresses. The package page is one full-width column | — |
| 26 Drafts, faster uploads, agency import | (2026-12-02) What staff type in a package's message or email is saved as they type and is there after signing out or closing the browser. Gallery uploads run six at a time with retries, a progress bar and "Try again". Agencies → Import CSV adds a list from a file: each column is matched by hand, with a preview | 047 |
| 27 Luxury portfolio | (2026-12-17) Public profiles redesigned: the cover photograph whole on black beside the name, measurements and booking button; the book in the approved order at each photo's own shape (no cropping), large pairs, a landscape alone, a category filter; a full-screen viewer with cross-fades and swipe. Dashboard → Talent → Media → "Organize portfolio": AI review of each photo (category, strength, quality flags, look-alikes; needs `ANTHROPIC_API_KEY` in Vercel, otherwise measured checks only), a proposed editorial running order the agent edits and approves. Photos are never edited. Categories live in `image_type`, no migration | — |
| 28 Hero videos | (2026-12-29) Every public page, the sign-in pages and the 404 page open with a silent black-and-white video cut from the Drive B-roll: eight edits, each in a wide and a phone version. The home image setting in Website → Settings is gone, since the video replaced it. "Watch the film" still plays the Vimeo film | — |
| 19 Team accounts | Second sign-in step for owner/administrators is now a 6-digit code emailed to their work address (028; authenticator app and Google still accepted); remove team members; optional temporary password when the owner approves a teammate (public sign-up API, no service role; they confirm their email and must choose their own password at first sign-in); My profile page with profile photo (team-avatars bucket) and password change | 027 |

## 3. What to do next (owner)

Done: migrations 019–025 applied, code merged to `main` and deployed, Vercel env vars (`SUPABASE_SECRET_KEY`, `GHL_WEBHOOK_SECRET`) set.

**Package emails need a mailbox in Vercel (2026-11-17):** add `SMTP_HOST=smtp.hostinger.com`, `SMTP_PORT=465`, `SMTP_USER` (the mailbox to send from, e.g. a bookings address rather than no-reply) and `SMTP_PASSWORD` under Vercel → Settings → Environment Variables, then redeploy. Until then "Send" opens the message in the staff member's own email app.

**GHL sync is working again (2026-11-03):** the owner replaced the token after an outage from 2026-10-08. It follows only "Onboarded/Active Models" (owner decision, 2026-10-31 and 2026-11-03; see `ghl-sync.md`). The first run was checked against real GHL: all 52 people on the pipeline are linked to a talent, nobody outside it was fetched in full, and a second run changed nothing. It still reads GHL's whole contact list to spot changes, but stores nothing for people outside the pipeline.

**"Retry failed" fixed (2026-11-10):** the 323 failed records on the GHL Sync page were left by the invalid-token outage and could not be retried, because a contact with two stopped jobs made the database refuse the whole retry and the error was not shown. Each record is now queued once and its stopped rows are closed. After deploying: Retry failed, then Run sync now.

**Stats belong to GHL, not CDS (owner, 2026-11-03).** They are GHL-only under Mapping and GHL snapshots are official, so they show on the website, comp cards and packages. What GHL lacks comes from CDS and what CDS lacks comes from GHL (040). Still to fix, in GHL: many Shoe Size values are letters, which count as blank.

**Talent and photo cleanup (owner, 2026-11-03):** talents and photos that are on neither CDS nor that pipeline were archived, not deleted, so they can be restored: 1 duplicate talent and 5 photos. CDS is the old database being moved into this app and GHL syncs through that pipeline only, so a model on either one stays.

**Merged records (owner, 2026-11-03):** two GHL drafts were the same people as published CDS records. Their GHL contacts now point at the published records (038) and the drafts are archived. The sync fills those records' blank fields and took their stats from GHL. Their published names were kept (conflicts resolved as "keep dashboard"). Other pairs sharing contact details are waiting on an owner answer.

**GHL sync (Phase 18)**, in order. Details are in `ghl-sync.md` → Setup.
1. ~~Apply migration 026~~ (done 2026-10-01; first sync run and verified).
2. Set `GHL_API_TOKEN`, `GHL_LOCATION_ID` and `CRON_SECRET` in Vercel, and `CRON_SECRET` as a GitHub Actions secret.
3. Run `node --env-file=.env scripts/ghl-initial-mapping.mjs --apply`, then **Run sync now**.
4. Create the "Sync to 42 Agency OS" GHL workflow pointing to `/api/integrations/ghl/events`.

Remaining from **`launch-checklist.md` §1**:
1. Import past GHL applications (`ghl-integration.md` §3). Choose only the forms that are real applications.
2. Configure Supabase Auth (SMTP, templates, leaked-password protection).
3. Set up MFA for owner and admins.
4. Create the GHL workflow for new submissions.
5. Run the smoke test.

Then work through §2 (content and legal pages) and §3 (domain cutover).

After that, the remaining unverified items are listed in `qa-report.md` → "Not yet verified". They need real data and accounts.

## 4. Key decisions (so they are not re-litigated)

- **One Supabase project.** `staging.md` explains the safeguards that replace staging.
- **Push directly to `main`**, no PRs (owner). Migrations are validated on PGlite and dry-run first.
- **Join Us stays on GHL;** our system mirrors it. One application per GHL contact.
- **Service role** is used only by the GHL webhook (`src/lib/supabase/admin.ts`), enforced by `tests/unit/boundaries.test.mts`.
- **Minors:** no public DOB, address or contacts; no structured data about talent; guardian required.
- **CSP without nonces,** so static pages keep working. CMS HTML is sanitised.
- **Two-step sign-in** for owner and administrator (`MFA_REQUIRED_ROLES`). A Google sign-in from the last 30 days counts as the second step (owner decision, `src/lib/mfa-policy.ts`). Password sign-ins, or a Google sign-in older than 30 days, need "Continue with Google" again or an authenticator code. Keep 2-Step Verification on for the Google accounts.
- **Brand accent:** burgundy `#9e1923` and gold `#d5a561` (public); dashboard accent `#a4502f`.

## 5. Open owner decisions

- Legal text for Privacy and Terms; application retention period.
- Finance scope (no invoicing today). Whether to keep the Medical module.
- Small label sizes (Lighthouse "legible font sizes").
- Supabase plan with backups (Pro recommended before real talent data). External penetration test.
