# Launch Runbook

Follow these steps **only after** merging the PR stack to `main` and confirming the remaining
owner approvals in `docs/HANDOFF.md`.

A noindex `workers.dev` preview is already live at
https://vitrine-preview.iammuneebrafi.workers.dev (Worker `vitrine-preview`, D1 `vitrine-preview`,
R2 `vitrine-preview-media`, `PUBLIC_NOINDEX=1`). Real captures are in that bucket and
`SHOW_CAPTURE_PREVIEW_NOTICE` is already `false`. Do not provision a second preview D1 or R2. To put
the merged `main` on that preview, run the GitHub action **Deploy preview**
(`.github/workflows/deploy-preview.yml`; the secrets it needs are listed in `docs/HANDOFF.md`). As of 2 Dec 2026 the preview `/api/v1/meta` counts are 1,648 scanned /
1,016 curated / 1,020 captured / 6,029 screenshots / 44,070 sections (see `docs/HANDOFF.md` for
branch, snapshots, and leftovers). The steps below are for the production cut after merge.

## 1. Pre-launch config & brand (skip for a temporary `workers.dev` preview)

1. Pick the final brand name and domain (must not include "Shopify").
2. Edit `src/config/site.ts` only — that is the switch. Do not hunt the repo for the old name:
   - `SITE_NAME` — wordmark, titles, OG alt text, API/MCP titles, web manifest, typographic OG cards
   - `SITE_TAGLINE` — default meta description and the default OG fallback
   - `SITE_DOMAIN` — production canonicals, sitemaps, and `CONTACT` addresses (`removals@`, `hello@`)
   - `LEGAL_ENTITY` — footer copyright / legal pages
   - `CONTACT` — already derived from `SITE_DOMAIN`; override only if a mailbox uses a different domain
   - `SHOW_CAPTURE_PREVIEW_NOTICE` is already `false` on this branch (real captures are live)
3. Regenerate baked brand assets (they read `SITE_NAME` / `SITE_TAGLINE` from `site.ts`):

   ```bash
   node scripts/build-og.mjs          # public/og-default.png
   npm run ops:og-images -- --public  # public/og/ (home, tools, guides, industries, section types)
   npm run ops:og-images -- --bucket <media bucket> --upload  # store, theme, app and compare cards
   ```

   `/site.webmanifest` is served from `src/pages/site.webmanifest.ts` and already uses `SITE_NAME`.
   Do not add a static `public/site.webmanifest`.

4. Set deploy env (not code):
   - Preview: `PUBLIC_NOINDEX=1` and `PUBLIC_SITE_URL` = the preview origin (canonicals, robots, sitemaps).
   - Production: omit `PUBLIC_NOINDEX`, attach the custom domain / route in Cloudflare, and let
     `SITE_URL` (`https://${SITE_DOMAIN}`) drive canonicals once `PUBLIC_SITE_URL` is unset.
5. Cloudflare / Access: update the Worker custom domain, Access application, and any allowed-origin
   lists to the new host. Wrangler service name (`vitrine-preview` today) is an infrastructure id —
   rename it only if you also update deploy scripts; it is not the public brand.
6. Do **not** rename `X-Vitrine-Build`, `X-Vitrine-Cache`, or `X-Vitrine-Page-Cache`. Those are
   operational telemetry that verify scripts depend on, not user-facing brand. The crawler UA is
   `${SITE_NAME}Bot` (from `src/lib/robots.ts`); after a rename, allow the new UA in any store
   robots exceptions you maintain by hand.
7. Confirm the brand does not contain "Shopify". Visible H1s and the wordmark must not say
   "Shopify"; titles, meta, JSON-LD, official product names, and the footer disclaimer may.
8. Check the switch:

   ```bash
   node scripts/lint-rules.mjs          # fails if the new SITE_NAME is hard-coded outside site.ts
   npm run lint && npm run check && npm test
   npm run ops:preflight -- --strict    # passes once database_id, SITE_DOMAIN, and notice are updated
   ```

### Brand / domain switch checklist

Renaming is a config change, not a code hunt. Do these, in order:

- [ ] Choose `SITE_NAME` and `SITE_DOMAIN` (no "Shopify" in either).
- [ ] Edit only `src/config/site.ts` (`SITE_NAME`, `SITE_TAGLINE`, `SITE_DOMAIN`, `LEGAL_ENTITY`, `CONTACT` if needed).
- [ ] `node scripts/build-og.mjs`
- [ ] `npm run ops:og-images -- --public`, then with `--bucket <media bucket> --upload` (after the name change, so card footers pick up `SITE_NAME`)
- [ ] Set `PUBLIC_SITE_URL` for preview deploys; unset it for production on the custom domain.
- [ ] Leave `PUBLIC_NOINDEX=1` on the preview Worker; omit it on production.
- [ ] Attach the custom domain / Access policy in Cloudflare; do not mint a second D1 or R2.
- [ ] Leave `X-Vitrine-*` response header names unchanged.
- [ ] `node scripts/lint-rules.mjs && npm run lint && npm run check && npm test`
- [ ] `npm run ops:preflight -- --strict` and `npm run ops:smoke -- https://<origin>`
- [ ] Spot-check a home/store/theme title, `/site.webmanifest`, `/robots.txt`, `/sitemap.xml`, and the footer legal line.

## 2. Create Cloudflare D1 & R2 resources

```bash
npx wrangler login
npx wrangler d1 create shopify-intel
npx wrangler r2 bucket create shopify-intel-media
```

Copy the UUID printed by `wrangler d1 create` into `wrangler.jsonc` (`d1_databases[0].database_id`,
replacing `00000000-0000-0000-0000-000000000000`).

Run the offline launch check to verify config and migrations:

```bash
npm run ops:preflight -- --strict   # passes once database_id, SITE_DOMAIN, and notice are updated
```

## 3. Apply D1 migrations & seed data

```bash
npx wrangler d1 migrations apply DB --remote
npm run db:build-seed
npx wrangler d1 execute DB --remote --file=.data/seed.sql
```

Confirm the row counts:

```bash
npx wrangler d1 execute DB --remote --command "SELECT COUNT(*) AS curated FROM stores WHERE is_curated = 1;"
```

## 4. Set Worker secrets

Never commit secrets to git and never set `DEV_SIGN_IN` in production. Generate random secrets
with `openssl rand -hex 32` and push each via Wrangler:

```bash
# Required for public API rate-limiting + admin break-glass + user sessions
npx wrangler secret put IP_HASH_SALT
npx wrangler secret put ADMIN_SESSION_SECRET
npx wrangler secret put USER_SESSION_SECRET

# Cloudflare Access (primary protection for /admin and /api/v1/admin)
npx wrangler secret put CF_ACCESS_TEAM_DOMAIN    # e.g. <team>.cloudflareaccess.com
npx wrangler secret put CF_ACCESS_AUD            # Access application AUD tag

# Optional break-glass admin password + machine API token
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put ADMIN_API_TOKEN          # 32+ random chars for scripts/ingest

# Optional admin removal-request notification target
npx wrangler secret put ADMIN_NOTIFY_EMAIL
```

### Whop accounts & Pro/Team (see `docs/ACCOUNTS.md`)

Start in Whop Sandbox (`WHOP_ENVIRONMENT=sandbox`), verify one end-to-end sign-in + checkout +
webhook delivery, then switch to production credentials:

```bash
npx wrangler secret put WHOP_CLIENT_ID
npx wrangler secret put WHOP_CLIENT_SECRET       # optional with PKCE, recommended for confidential client
npx wrangler secret put WHOP_WEBHOOK_SECRET      # ws_... for https://<origin>/api/whop/webhook
npx wrangler secret put WHOP_PRO_PRODUCT_ID      # prod_...
npx wrangler secret put WHOP_TEAM_PRODUCT_ID     # prod_...
npx wrangler secret put WHOP_CHECKOUT_PRO_MONTHLY
npx wrangler secret put WHOP_CHECKOUT_PRO_YEARLY
npx wrangler secret put WHOP_CHECKOUT_TEAM_MONTHLY
npx wrangler secret put WHOP_CHECKOUT_TEAM_YEARLY
# Optional while testing in sandbox only:
# npx wrangler secret put WHOP_ENVIRONMENT
```

## 5. Protect `/admin` with Cloudflare Access

In Cloudflare Zero Trust → Access → Applications, add a Self-hosted application covering:

- `<your-domain>/admin*`
- `<your-domain>/api/v1/admin*`

For automated scripts (`crawl:ingest`, `capture:ingest`, maintenance purge), create an Access
Service Token and send `CF-Access-Client-Id` + `CF-Access-Client-Secret` alongside
`Authorization: Bearer <ADMIN_API_TOKEN>`.

## 6. Build & deploy the Worker

For a `workers.dev` preview (before setting a custom domain), pass `PUBLIC_SITE_URL` so canonicals,
`robots.txt`, and sitemaps match the preview origin. The current preview is
`https://vitrine-preview.iammuneebrafi.workers.dev` (redeploy that Worker; do not create a new one):

```bash
PUBLIC_NOINDEX=1 PUBLIC_SITE_URL="https://vitrine-preview.iammuneebrafi.workers.dev" npm run build
npx wrangler deploy
```

A preview that must stay out of Google is built with `PUBLIC_NOINDEX=1` as well: `robots.txt`
becomes `Disallow: /` and every response carries `X-Robots-Tag: noindex, nofollow`. Leave the
variable out of the production build.

For custom-domain production (after updating `SITE_DOMAIN` in `src/config/site.ts` and attaching
the custom domain / route in Cloudflare Workers):

```bash
npm run build
npx wrangler deploy
```

## 7. Post-deploy smoke checks & Search Console

Run the read-only HTTP smoke suite against the deployed origin:

```bash
npm run ops:smoke -- https://<your-deployed-origin>
```

It verifies `/`, `/robots.txt`, `/sitemap.xml`, `/sitemaps/core.xml`, `/sitemaps/sections.xml`,
`/og-default.png`, `/api/v1/meta`, public API v1 (`/api/v1`, OpenAPI, a stores/theme/search
sample), `POST /mcp` (`tools/list` = 28 tools and a `tools/call getMeta`), `/pro` (`FAQPage`
JSON-LD when Pro is on, or `302 /` when `PRO_ENABLED` is off), `/teardowns`, sitemap locs
matching the origin, robots.txt vs `X-Robots-Tag` (preview lock or production indexability),
and that `/admin` + `/account` redirect closed (`302`, `no-store`, `noindex`).

Then:

1. Submit `https://<your-domain>/sitemap.xml` in Google Search Console (all search steps:
   `docs/SEO.md`).
2. Optionally upload verified `.data/captures/` assets to the R2 `MEDIA` bucket, set
   `SHOW_CAPTURE_PREVIEW_NOTICE = false` in `src/config/site.ts`, and redeploy.
3. Optionally enable the daily retention purge (`POST /api/v1/admin/maintenance/purge-removal-records`
   or uncomment `triggers.crons` in `wrangler.jsonc` once a `scheduled()` handler is wired).
