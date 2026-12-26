# Handoff

_Last updated: 26 Dec 2026, branch `feat/20-ui-content-seo`. Update this file before stopping for any
reason._

## Status

- **The site was rebuilt on `feat/20-ui-content-seo`.** New look, every page redone, new tools, rewritten
  content and a full SEO pass. It is pull request **#20** into `main` and contains everything from
  PRs #1 to #19, so merging it is enough; the older PRs can then be closed. Do not merge `pr-screenshots` (images
  only).
- **It is not live yet.** The preview at https://vitrine-preview.iammuneebrafi.workers.dev still runs
  the old `feat/19-launch-prep`. Deploying is the owner's step (below).
- Preview resources: Worker `vitrine-preview`, D1 `vitrine-preview`, R2 `vitrine-preview-media`,
  built with `PUBLIC_NOINDEX=1`. Never create a second preview D1 or R2.
- Live data on the preview: about 1,650 stores scanned, 1,016 of them picked by hand and
  photographed. That database is the only complete copy of the captures: never re-seed it.

### What is new on this branch

| Area             | What a visitor gets                                                                                                           | Where                                                   |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Look             | White, black and one ticket yellow, one typeface, yellow price tags as the signature. Light and dark.                         | `docs/DESIGN.md`, `/design-system`                      |
| Theme detector   | Paste any store address: theme, version, price, apps by job. Works for stores we never scanned.                               | `/theme-detector`, `src/server/detect/`                 |
| Theme finder     | "What do you sell?" → the themes such stores really run, with examples.                                                       | `/theme-finder`                                         |
| Home             | Check a store, pick your industry and see what stores like yours run.                                                         | `src/components/home/`, `getInsights`                   |
| Stores           | Whole pages with each section named, apps by job with prices, what the same setup costs.                                      | `/stores`, `/stores/category`                           |
| Apps             | Start from the job, then the ranking. App pages show where the app appears on real pages, plans, who runs it.                 | `/apps`, `/apps/categories`                             |
| Compare          | A straight answer per pair ("Pick X if you want…") with the numbers behind it. 113 pairs, chosen by what people weigh         | `/compare`, `data/curation/comparisons.json`            |
| Alternatives     | By reason: pay less, better rating, what others run.                                                                          | `/alternatives`                                         |
| Sections         | Examples by part of the page, with what to get right in yours.                                                                | `/sections`                                             |
| Guides           | Eight guides counted from our own data. They update themselves when the data changes.                                         | `/guides`, `src/components/guides/`                     |
| Teardowns        | All twelve rewritten and checked against the captures on 26 Dec 2026.                                                         | `data/curation/teardowns/`                              |
| SEO              | Titles, descriptions, canonicals, structured data, split sitemaps, `llms.txt`, share cards, internal links.                   | `docs/SEO.md`                                           |
| Data corrections | Wrong app categories, one app counted twice, 170 app names shortened to the brand, wrong store logos hidden (checked by eye). | `data/curation/apps.json`, migrations `0010` and `0011` |

### One set of stores (changed on this branch)

The old site mixed two counts, all 1,650 scanned stores on some pages and the hand-picked ones on others,
so the same app had a different share from page to page. Now only the hand-picked stores are listed and
counted, and every number can be checked by opening the stores behind it. The other scanned stores stay
in the database as `hidden`; the theme detector still reads any store live. To list one, pick it in
the admin (Hand-picked on, status active). The rule is in `scripts/seed/build.ts` and
`scripts/ops/content-sql.ts`.

## Owner's steps, in order

1. **Merge pull request #20** (`feat/20-ui-content-seo` into `main`) on GitHub.
2. **Deploy the preview.** Either way works:
   - _From GitHub, no laptop:_ add three repository secrets once (Settings → Secrets and variables →
     Actions): `CLOUDFLARE_API_TOKEN` (rights: Edit Cloudflare Workers, D1 Edit, Workers R2 Edit),
     `CLOUDFLARE_ACCOUNT_ID` and `PREVIEW_D1_ID`. Then Actions → **Deploy preview** → Run workflow.
     It tests, builds, migrates, updates the texts in the live database, deploys, checks the site
     and rebuilds the precomputed pages. The last step has not been run against Cloudflare yet; if
     it fails, the site still works, only slower.
   - _From the MacBook:_ `npx wrangler login`, then the same commands as in
     `.github/workflows/deploy-preview.yml`.
3. **Try the theme detector on a few real stores** after the deploy. It is tested against saved
   pages, not yet against the open internet.
4. **Pick the final name and domain.** See `docs/LAUNCH.md` §1. After that: production deploy without
   `PUBLIC_NOINDEX`, then Search Console (`docs/SEO.md` has the list).

## Open questions for the owner

- The GitHub repository is **public**, though the docs call it private. The whole history was scanned
  on 26 Dec 2026 and holds no keys or passwords. Make it private if the code should not be seen.
- `SITE_DOMAIN` in `src/config/site.ts` is still `vitrine.example`, so the contact address on the site
  (`hello@…`) does not work until the domain is chosen and mail is set up.
- Final brand name and domain (neither may contain "Shopify").
- Many captures were taken around Black Friday, so sale banners show. Recapture in January?
- `hatchsleep.com` shows Hug Sleep's pages in the live captures. Recapture or remove it?
- Whop: account, live keys, prices, and whether to sell a Pro plan at launch at all. `PRO_ENABLED` is
  off, and no page mentions Pro.
- Legal: address of the entity, refund policy, and a lawyer's look at `/privacy` and `/terms`.

## Known leftovers

- On phones a few small targets are under 44 px high: the yellow tags that link (26 to 36 px).
- The names of `springerpets.com` and `cocofloss.com` may be out of date: their logos read
  "springland" and "COCOLAB".
- Section labels come from an automatic reader and are sometimes wrong in the live data (Thursday
  Boot Co.'s product page has two "heroes", Marine Layer's reviews are filed as "newsletter").
- Rebuy has no price or rating: its App Store listing could not be read.
- Share cards with a photo (stores, themes, apps, comparisons) are drawn by `npm run ops:og-images` and
  need one upload; until then those pages use the general card. See `docs/SEO.md`.
- Local databases hold drawn placeholders instead of captures, so section crops on app pages look like
  sketches there. The live site has the photos.

## Phase 2 decisions (owner approved phase 2; small calls made by the agent)

- **Cart captures dropped.** Filling a cart needs `POST /cart/add.js`, which Shopify's robots.txt
  disallows. Page types are home, collection and product; cart-only section types show no crops.
- **Identifying crawler.** Every request carries `VitrineBot/1.0 (+<site>/methodology#crawler)`
  (appended to a real browser UA for captures, so layouts render normally). robots.txt is read
  for our token, then `*`; a network error retries once, then counts as "disallowed". Opt-out
  instructions are on /methodology#crawler. The UA did not break captures (0 failures so far).
- **Stable ids + row-diff syncs.** `data/curation/ids.json` keeps store/app/theme/app-category ids
  forever; the remote D1 is never re-seeded, only diffed with `scripts/ops/d1-sync.ts` (the D1
  free plan's 100k rows written/day is account-wide and shared with other products). Stores that
  are opted out, tombstoned, blocked or hidden remotely are never touched by a sync.
- **Capture preview notice off** once real captures are live.
- **More stores.** Curated stores grow in niche-balanced batches (`scripts/curation/suggest_stores.py`):
  English storefronts with a detected theme and ≥3 apps, category from the store's own name,
  title and description (keyword rules, margin ≥2), at most ~30 per category. Names/categories are
  editorial suggestions in `data/curation/stores.json`; country only from an unambiguous ccTLD.
- **More apps.** `npm run seed:import-apps` adds every signature app that was really detected on a
  scanned store and has a cached App Store listing (no undetected or listing-less apps): +350 apps,
  449 total. Trustpilot stays unmatched (override).
- **Weekly crawler.** Cron Trigger every 10 minutes scans one store (round-robin, ≈ every store
  weekly) from the HTML only, with precise signals (99% precision vs the browser crawler on a 35-store
  check, ~1.5 ms CPU). It records theme switches/version bumps and newly seen apps; it never closes
  apps and never rebuilds derived tables remotely (a full rebuild rewrites ~60k rows). Once it runs,
  scan/history tables are remote-owned: d1-sync must not overwrite them.
- **Second store batch (297 curated).** Same rules with ≥2 apps and ≤40 per category, after the
  26 Nov browser crawl added each store's title/description/language. Left out: the operator's own
  store (xovist.com) and thin pages. About 30 names/categories were corrected by hand.
- **26 Nov crawl is the history baseline.** It re-scanned 929 stores with newer signatures, so the
  apps it adds over the 17 Nov scan are mostly detection gains, not installs. "Newly seen" alerts
  or trend pages should only count changes from the weekly crawler onwards. A seed row that never
  named a theme is filled in place, not recorded as a theme switch.
- **Teardowns follow the captures.** Notes point at sections that were really captured; where an
  app's placement isn't in the page code, the note says so instead of guessing.

## Owner decisions still in force (from #12)

- **Legal:** entity `Xovist` (`LEGAL_ENTITY`), governing law Pakistan, removal records retained 2
  years (`purgeExpiredRemovalRecords`), "within 3 business days" SLA, notifications logged for
  `ADMIN_NOTIFY_EMAIL`.
- **Pro** (`src/components/static/content.ts`): Free (home-page screenshots + basic data), Pro
  ($12/mo or $120/yr), Team (3 seats, $39/mo or $390/yr), yearly = 2 months free.
- **Admin:** Cloudflare Access primary + break-glass password backup; approving removal creates
  permanent `capture_blocks`; protected `/api/v1/admin/*` + protected OpenAPI doc.
- **Product:** equal usage shares a rank; `/compare` only renders curated pairs (others 404);
  teardown byline "Editorial team"; only hand-picked stores are listed.
- **Data:** `trustpilot` unlinked from Trustgear; Hyper affiliate link removed (`overrides.json`).

## How to run locally

```bash
npm install
npm run setup        # builds .data/seed.sql and loads it into local D1 (.wrangler/state)
npm run setup:demo   # the same, with the drawn placeholder pages counted as captures (CI uses this)
npm run dev          # http://localhost:4321 (Astro 7 SSR inside workerd, local D1 + R2)
```

- Checks:
  - `npm run lint` (project rules + Prettier)
  - `npm run check` (`astro check`)
  - `npm test` (Vitest)
  - `npm run build && npm run size`
  - `npm run ops:preflight` (offline config + migration + asset parity audit)
  - `npm run test:e2e` (Playwright at 390px and 1440px against `astro preview`)
  - `npm run budget:queries` (dev server up: fails if any route exceeds 45 D1 statements)
- Fresh store facts in dev: `npm run crawl -- --curated`, then (dev up) `npm run crawl:ingest`
  with a local throwaway `ADMIN_API_TOKEN` (32+ chars) in `.dev.vars`. See `docs/CRAWL.md`.
- Real captures in dev: `npm run capture` (Playwright → `.data/captures/`), then stop dev and
  `npm run capture:ingest` (local R2 + D1). Re-run `capture:ingest` after every `npm run setup`.
- Screenshots of any routes: `npm run screens -- --base http://127.0.0.1:4321 / /themes`.
  Add `--theme dark` for dark mode.

## Where things are

| Area                                         | Read first                                                                 |
| -------------------------------------------- | -------------------------------------------------------------------------- |
| Launch runbook & smoke checks                | `docs/LAUNCH.md`, `scripts/ops/preflight.ts`                               |
| Visual direction (v3) and product            | `docs/DESIGN.md`, `docs/PRODUCT.md`, `/design-system`                      |
| SEO                                          | `docs/SEO.md`, `src/lib/seo.ts`                                            |
| Guides and teardowns                         | `src/components/guides/`, `data/curation/teardowns/`                       |
| Theme detector                               | `src/server/detect/`, `src/components/detector/`                           |
| Architecture                                 | `docs/ARCHITECTURE.md`                                                     |
| API (one definition → HTTP, in-process, MCP) | `docs/API.md`, `src/server/api/v1/`                                        |
| MCP server (`/mcp`, 28 read-only tools)      | `docs/MCP.md`, `src/server/mcp/`                                           |
| Accounts + Pro (Whop)                        | `docs/ACCOUNTS.md`, `src/server/whop/`, `src/server/account/`              |
| Schema + seed                                | `migrations/*.sql`, `scripts/build-seed.ts`, `data/curation/*`             |
| Capture + crawler + Theme Store facts        | `docs/CAPTURE.md`, `docs/CRAWL.md`, `scripts/capture/*`, `scripts/crawl/*` |
| Pages                                        | `src/pages/**`, area components in `src/components/<area>/`                |
| Admin + auth + security headers              | `src/middleware.ts`, `src/server/auth/`, `src/server/admin/`               |

## Gotchas

- Run the admin e2e tests with the right `ADMIN_PASSWORD`. Wrong ones trip the sign-in lockout and
  every admin test fails for up to 15 minutes.
- `npm run test:e2e` tests the last build. Run `npm run build` first.
- Shared CSS classes live in `src/styles`. Before removing one as unused, search the `.astro` files
  for the class name too: a page can use it without styling it.
- If the deploy workflow stops at the migrations, compare with
  `npx wrangler d1 migrations list DB --remote`.
- `e2e` reads the data it asserts on from `/api/v1/...` (placeholder or captured), so it passes
  both on a fresh `npm run setup` and after `npm run capture:ingest`. Admin e2e needs
  `ADMIN_PASSWORD` exported from `.dev.vars` locally.
- Run Node scripts under `scripts/` with `node` (Node 22+ type stripping): no TypeScript
  parameter properties or enums.
- `npm run capture:ingest` writes the local D1 through Wrangler's platform proxy: stop `astro dev`
  first (or restart it afterwards) so it sees the new rows.
- New migrations on a local D1 that holds captures: `npx wrangler d1 migrations apply DB --local`
  (keeps the data); `npm run setup` rebuilds from the seed and drops ingested captures.
- Account e2e needs `DEV_SIGN_IN=1` + `USER_SESSION_SECRET` (+ `WHOP_WEBHOOK_SECRET`,
  `WHOP_PRO_PRODUCT_ID` for the webhook test) in `.dev.vars`; it skips itself otherwise.
- Astro ≥6 removed `Astro.locals.runtime`; use `import { env } from 'cloudflare:workers'`.
- Astro 7 runs `astro dev`/`astro preview` as managed **background** processes when it detects an
  AI agent (`AI_AGENT`/`CLAUDECODE` env). Unset those env vars or use `npx astro dev status|stop`.
- Astro drops whitespace at line breaks next to inline tags/expressions (`word.{expr}` →
  "word.How"). Add `{' '}` explicitly and eyeball rendered text.
- D1 free plan: 50 queries (statements) per request. Never call an endpoint once per row; run
  `npm run budget:queries` before review (fails above 45).
- App icons and store logos are mirrored in R2 (`data/curation/icons.json`). A logo whose file does not
  prove it is the store's own is hidden (`unverified`, written by `scripts/icons/audit-stores.ts`).
- `npm run setup` rewrites `data/curation/ids.json`; only commit it when stores or apps were added.
- `PAGE_CACHE_SCHEMA` (`src/server/page-cache.ts`) must go up when an API response changes shape.
- `buildContentSql` (`scripts/ops/content-sql.ts`) carries names, comparisons and teardowns to a live
  database. New kinds of curated content need a line there.
