# Handoff

_Last updated: 26 Dec 2026, branch `feat/21-quality-brand-seo`, pull request #21, checks green. Update this file before stopping for any
reason._

## Status

- Pull request #20 (the redesign) is merged. This branch is the next one: a real brand, better pages
  everywhere, two new tools, many new pages for search, text versions for AI assistants, and a clean-up
  of weak stores and broken pictures.
- **Neither is live yet.** The preview at https://vitrine-preview.iammuneebrafi.workers.dev still runs
  the old `feat/19-launch-prep`. Deploying is the owner's step (below).
- Preview resources: Worker `vitrine-preview`, D1 `vitrine-preview`, R2 `vitrine-preview-media`, built
  with `PUBLIC_NOINDEX=1`. Never create a second preview D1 or R2, and never re-seed the live database:
  it is the only complete copy of the captures.
- **Two agents work on this repo.** Grokbot takes the pictures, adds stores and checks facts: his work
  list is `docs/GROKBOT.md`, his log `docs/grokbot/LOG.md`. Claude does design, pages, texts and SEO.
  Neither works on the other's branch.

### What is new on this branch

| Area             | What changed                                                                                                                          | Where                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Brand            | A mark (two price tags crossed into a V), logo, icons, share cards, `/brand` with downloads, motion rules                             | `src/lib/brand-mark.ts`, `docs/DESIGN.md`                  |
| Home             | A page inspector that follows the scroll, the app bill as one big price tag, questions, industry links                                | `src/components/home/`                                     |
| Header, footer   | Tools menu; footer with a store check and the name across the page                                                                    | `src/components/site/`                                     |
| Stack planner    | Pick what you sell, get the usual apps, swap them, see the monthly bill. Starts from any store with `?store=`                         | `/stack-planner`, `src/components/planner/`                |
| Industry pages   | Best themes and best apps per industry, and every store that runs an app                                                              | `/themes/for/*`, `/apps/for/*`, `/apps/<app>/stores`       |
| Stores, themes   | What stands out, copy the setup, keyboard page viewer, "Is it for you?", a year's cost, compare two or three themes                   | `src/components/stores/`, `src/components/themes/`         |
| Apps, compare    | Reasons with their proof, industries, what goes with it, plans side by side                                                           | `src/components/apps/`, `src/components/compare/`          |
| Sections, guides | Filter by industry, checklists per section, short answers, next and previous teardown                                                 | `src/components/sections/`, `src/components/teardowns/`    |
| For assistants   | Every main page as text at its address plus `.md`, `llms.txt`, `llms-full.txt`, `/data` as CSV and JSON, `/feed.xml`, IndexNow script | `src/server/markdown/`, `docs/SEO.md`                      |
| Quality          | 37 stores hidden, 225 pictures taken down, 82 cut above their blank part, 378 blank sections hidden, 76 store names corrected         | `data/curation/quality.json`, `store-names.json`           |
| Capture script   | Slower scroll, waits for pictures, tries again, refuses half-empty pages, takes a list                                                | `scripts/capture/`, `docs/CAPTURE.md`                      |
| Live data        | 645 stores showed no apps on the live site (rows never sent). The next deploy fills them                                              | `scripts/ops/live-update.ts`, `scripts/ops/content-sql.ts` |

### How the live data is updated now

`scripts/ops/live-update.ts` copies the live tables, applies the texts, the hidden stores and the counts
to the copy, and writes only the rows that differ. The first run writes about 83,000 rows of the 100,000 a
day the free plan allows, later runs a handful. It refuses above 90,000. A store taken out of `hidden` in
`quality.json` comes back by itself; one hidden in the admin or removed on request never does.

## Owner's steps, in order

1. **Merge the pull request** of this branch on GitHub.
2. **Deploy the preview** on a day when Grokbot is not sending pictures (both use the same daily limit).
   _From GitHub, no laptop:_ add three repository secrets once (Settings → Secrets and variables →
   Actions): `CLOUDFLARE_API_TOKEN` (rights: Edit Cloudflare Workers, D1 Edit, Workers R2 Edit),
   `CLOUDFLARE_ACCOUNT_ID` and `PREVIEW_D1_ID`. Then Actions → **Deploy preview** → Run workflow.
   _From the MacBook:_ `npx wrangler login`, then the commands in `.github/workflows/deploy-preview.yml`.
3. **Check it:** Actions → **Check live site** opens every store and picture and lists what is broken.
   Try the theme detector on a few real stores: it is tested against saved pages only.
4. **Pick the final name and domain.** See `docs/LAUNCH.md` §1. After that: production deploy without
   `PUBLIC_NOINDEX`, then Search Console (`docs/SEO.md` has the list).

## Open questions for the owner

- **The name.** The brand is built around "Vitrine" and the V of the mark. A name with another first
  letter needs a new mark. Neither name nor domain may contain "Shopify".
- `SITE_DOMAIN` in `src/config/site.ts` is still `vitrine.example`, so the contact address on the site
  (`hello@…`) does not work until the domain is chosen and mail is set up.
- 37 stores are hidden. Some are taste calls; the reasons are in `quality.json` and each can come back.
- Two brands are listed twice: plusplususa.com and plus-plus.com, maileg.com and mailegusa.com.
- The GitHub repository is **public**, though the docs call it private. The whole history was scanned
  on 26 Dec 2026 and holds no keys or passwords. Make it private if the code should not be seen.
- Many captures were taken around Black Friday, so sale banners show. Grokbot's list has them for January.
- Whop: account, live keys, prices, and whether to sell a Pro plan at launch at all. `PRO_ENABLED` is
  off, and no page mentions Pro.
- Legal: address of the entity, refund policy, and a lawyer's look at `/privacy` and `/terms`.

## Known leftovers

- Section labels come from an automatic reader and are sometimes wrong in the live data (Thursday
  Boot Co.'s product page has two "heroes", Marine Layer's reviews are filed as "newsletter").
- 31 apps have no price or rating (Rebuy and ShopMy are the most used): on Grokbot's list.
- Share cards with a photo (stores, themes, apps, comparisons) are drawn by `npm run ops:og-images` and
  need one upload; until then those pages use the general card. See `docs/SEO.md`.
- The page cache must be rebuilt after a deploy (the workflow does it): responses changed shape.
- Local databases hold drawn placeholders instead of captures, so many pictures look like sketches
  there. The live site has the photos.
- The checklists on the industry pages (`src/components/industry/trades.ts`) are our judgment, not data.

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
