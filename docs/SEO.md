# Search: rules, checks and launch steps

The site should be found for three kinds of question: "what theme does X use", "best Shopify
<industry> stores", and "which theme or app should I pick". Every indexed page answers one of them.

## Rules

Most of this lives in `src/lib/seo.ts` and `src/layouts/BaseLayout.astro`, so a page only passes
plain facts.

- **Title**: unique, what people type first, at most 60 characters. The brand is added when the
  whole stays within 65. Offer several lengths with `fitting(60, long, shorter, shortest)`.
- **Description**: unique, 120 to 155 characters, says what the visitor gets. Build it with
  `describe(first, ...more)`, which only adds sentences that show whole.
- **H1**: one per page, never contains "Shopify". Titles and descriptions may.
- **Canonical**: the plain address, never a query. Pass `canonical` as a path.
- **Views are noindex, follow**: any query parameter (filter, sort, device, page two) makes the page
  noindex by itself. Tracking parameters such as `utm_source` do not.
- **Addresses are lowercase**: dynamic pages start with `lowercaseHref()`. Astro removes a trailing
  slash (301) in the built site; the dev server shows a 404 page for it instead.
- **Structured data**: one `@graph` per page. Pass `crumbs` (the same ones the page shows) and
  `jsonLd` nodes made with `itemList()` and `organization()`. State only what we know. Never mark up
  App Store or Theme Store ratings as ours, and use `FAQPage` only where the questions are visible.
- **Social image**: `shareOgSrc(kind, key)`. It returns a card only when the card exists.
- **Links**: every indexed page is within three clicks of home. Industry hubs link to every store in
  them. `GuideLinks.astro` puts guides on the pages where they help.

## What is indexed

| Pages                                                        | Indexed                          | Why not the rest                                   |
| ------------------------------------------------------------ | -------------------------------- | -------------------------------------------------- |
| Home, index pages, tools, guides, teardowns, about and legal | All                              |                                                    |
| Stores                                                       | Active, with pages to show       | A store we only detected has little to read        |
| Industries                                                   | All                              |                                                    |
| Themes, and `/themes/<x>/stores`                             | All; galleries from 6 stores     | The theme page already shows the first stores      |
| `/themes/for/<industry>`                                     | From 15 stores on a known theme  | A ranking on a handful of stores is no answer      |
| Apps                                                         | Seen on one store or more        | Never seen: only a copy of the App Store listing   |
| `/apps/<x>/stores`                                           | From 6 stores                    | The app page already shows them                    |
| `/apps/for/<industry>`                                       | From 30 stores in the industry   | Shares of a small sample swing too much            |
| App categories                                               | From 3 apps and 5 stores         | Nothing to compare                                 |
| Comparisons                                                  | All                              |                                                    |
| Alternatives                                                 | Themes; apps on 5 stores or more | Below that, neighbours share up to 77% of the text |
| Section types                                                | From 5 stores                    | Too few examples                                   |
| Single sections, search, saved, sign-in, account, admin      | No                               | Thin, private or endless                           |

The limits are constants in `src/lib/seo.ts` and `src/lib/section-leads.ts`. Pages and sitemaps read
the same ones: change them there only.

**Sitemaps**: `/sitemap.xml` lists `core`, `stores`, `themes`, `apps`, `compare` and `sections`
(`src/server/repo/sitemap.ts`), with real dates and capture images. `npm run ops:page-cache` stores
them ahead of time.

**robots.txt** keeps crawlers out of `/admin`, `/account`, `/api/`, `/go/`, live checks, search and
addresses with two filters at once (endless combinations). AI crawlers are allowed on purpose: we
want to be quoted with a link. `/llms.txt` tells them what the site is and how to cite it. A build
with `PUBLIC_NOINDEX=1` blocks everything.

## For assistants and other programs

Everything here is built from the same API answers as the pages (`src/server/markdown`,
`src/server/open-data`), so it cannot say something else.

- **Pages as text**: every store, theme, app, comparison, alternatives, section type, teardown,
  industry, app category and guide page has a markdown version at its address plus `.md`
  (`/stores/youngla.com.md`). It opens with the answer, then the facts with their dates, how they
  were counted and which page to cite. It sends `X-Robots-Tag: noindex` and a `Link` header with
  the page as canonical, so Google keeps the page. Pages name it with
  `<link rel="alternate" type="text/markdown">`: pass `markdown` to `BaseLayout`. In a builder,
  write with the `mark` tag: it escapes every value that comes from data.
- **`/llms.txt`** says what is here and where; **`/llms-full.txt`** adds the main numbers and links
  to every text version (about 50 KB, the limit in the tests is 200 KB).
- **`/data`** offers six tables of totals as CSV and JSON, with `Dataset` markup. Totals only: a
  file never lists stores. The wording on reuse follows "Reusing our data" on `/terms`; change both.
- **`/feed.xml`** (Atom) lists guides and teardowns with the dates of their text.
- **Crawlers**: `src/pages/robots.txt.ts` names the assistants' crawlers in three groups: search,
  visits on behalf of a person, and training. All are allowed, by the owner's decision. To close
  one group, take it out of the shared list and give it a group of its own with `Disallow: /`.

### IndexNow

Bing, Yandex and others accept a message with the addresses that changed. Google does not take part.

1. Make a key once: `openssl rand -hex 16`. Set it with `npx wrangler secret put INDEXNOW_KEY`. The
   site then answers `/<key>.txt` with it. The key is public by design, but keep it out of the repo.
2. After a deploy or a data update, look at what would be sent, then send it:

   ```bash
   npm run ops:indexnow -- --base https://<domain>
   INDEXNOW_KEY=<key> npm run ops:indexnow -- --base https://<domain> --submit
   ```

It compares the live sitemaps with the copy it kept in `.data/indexnow/` after the last sending. New,
changed and removed pages are sent. `--since 2026-12-01` sends what changed from that day on. It
refuses a preview build and a site that does not serve the key.

## Check it

```bash
npm run dev
npm run ops:seo-audit                                    # a sample of every kind of page
npm run ops:seo-audit -- --depth                         # clicks from home as well
npm run ops:seo-audit -- --all --base https://<domain>   # every indexed URL, on the live site
```

It exits with 1 on an error (status, canonical, noindex, structured data, missing social image,
dead link, duplicate title). Warnings are things to look at. `tests/unit/seo.test.ts`,
`tests/unit/sitemap.test.ts` and `tests/e2e/seo.spec.ts` hold the basics in CI.

## Launch steps (owner)

1. Set the final name and domain in `src/config/site.ts`, then run `node scripts/build-og.mjs` and
   `npm run ops:og-images -- --public`.
2. Upload the store, theme, app and comparison cards (`docs/CAPTURE.md`, step 9), commit
   `data/curation/share-cards.json`, and rebuild the page cache.
3. Build **without** `PUBLIC_NOINDEX` and deploy. Open `/robots.txt`: it must not say `Disallow: /`
   on a line of its own.
4. In Cloudflare, look at the bot settings of the domain. If AI bots are blocked or a managed
   robots.txt is on, turn that off, or ChatGPT, Claude and Perplexity cannot read the site.
5. Google Search Console: add the domain as a _Domain_ property, submit `/sitemap.xml`, and ask for
   indexing of `/`, `/theme-detector`, `/theme-finder`, `/guides` and two industry pages.
6. Bing Webmaster Tools: import the property from Search Console. Bing also feeds other assistants.
7. Run the audit with `--all` against the live domain.
8. Set the IndexNow key and send the first message (above).

### What to watch

- **Weeks 1 to 4, Pages report**: indexed pages should rise towards the sitemap count. "Crawled,
  currently not indexed" on many app or alternatives pages means they are too thin: raise the
  limits above rather than asking Google again.
- **Search results report**: pages with impressions and few clicks need a better title. Queries at
  positions 5 to 15 show which guide or hub to improve next.
- **Expected notices**: app and theme pages may be reported as software without `review` or
  `aggregateRating`. That is on purpose, because those ratings are not ours.
- **Core Web Vitals**: needs a few weeks of visits before it shows anything.
