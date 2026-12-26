/**
 * XML sitemaps, one file per kind of page. Every URL listed here must be canonical, public and
 * indexable: the thresholds are the ones the pages use for noindex (lib/seo.ts, section-leads.ts).
 * lastmod is the day the page's data changed; pages without such a day carry none.
 *
 * To add a file: add it to SITEMAPS. The index, the route (/sitemaps/<name>.xml) and the page
 * cache (scripts/ops/rebuild-page-cache.ts) all read that list.
 */
import { GUIDES, guideHref } from '../../components/guides/registry.ts';
import { LEGAL_UPDATED } from '../../components/static/content.ts';
import { PRO_ENABLED } from '../../config/flags.ts';
import { topThumbKey } from '../../lib/media.ts';
import { MIN_TYPE_STORES } from '../../lib/section-leads.ts';
import {
  MIN_ALTERNATIVES_STORES,
  MIN_APP_GALLERY_STORES,
  MIN_CATEGORY_APPS,
  MIN_CATEGORY_STORES,
  MIN_GALLERY_STORES,
  MIN_INDUSTRY_APP_STORES,
  MIN_INDUSTRY_THEME_STORES,
  MOVED_APP_CATEGORIES,
} from '../../lib/seo.ts';
import { canonicalStoreDomain } from '../../lib/store-aliases.ts';
import type { SectionType } from '../../lib/taxonomy.ts';
import { hrefs } from '../api/v1/hrefs.ts';
import type { Db } from '../db/types.ts';

interface SitemapUrl {
  path: string;
  lastmod?: string | undefined;
  /** Site paths of pictures the page shows. */
  images?: string[];
}

/** Index and tool pages: they change whenever the data does. */
const DATA_PATHS = [
  '/',
  '/stores',
  '/stores/category',
  '/themes',
  '/themes/for',
  '/apps',
  '/apps/for',
  '/apps/categories',
  '/sections',
  '/teardowns',
  '/guides',
  '/data',
  '/theme-detector',
  '/theme-finder',
  '/stack-planner',
  '/compare',
  '/alternatives',
] as const;
const DOC_PATHS = ['/methodology', '/affiliate-disclosure', '/privacy', '/terms'] as const;
/** No honest date of change is kept for these. */
const PLAIN_PATHS = ['/about', '/brand', '/developers', '/opt-out'] as const;

const xmlEscape = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');

const isoDay = (value: string | null | undefined): string | undefined =>
  value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : undefined;
const latest = (...days: (string | null | undefined)[]): string | undefined =>
  days
    .flatMap((d) => isoDay(d) ?? [])
    .sort()
    .pop();

async function dataDay(db: Db): Promise<string | undefined> {
  const row = await db.first<{ value: string }>(
    "SELECT MAX(substr(value, 1, 10)) AS value FROM meta WHERE key IN ('data_as_of', 'crawl_last_at')",
  );
  return isoDay(row?.value);
}

function renderUrlSet(origin: string, entries: readonly SitemapUrl[]): string {
  const base = origin.replace(/\/$/, '');
  const seen = new Set<string>();
  const lines = entries.flatMap(({ path, lastmod, images = [] }) => {
    if (seen.has(path)) return [];
    seen.add(path);
    const pictures = images
      .map((src) => `<image:image><image:loc>${xmlEscape(base + src)}</image:loc></image:image>`)
      .join('');
    return `  <url><loc>${xmlEscape(base + path)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}${pictures}</url>`;
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...lines,
    '</urlset>',
    '',
  ].join('\n');
}

/** Home, index pages, tools, guides, teardowns and the pages about the site. */
async function coreUrls(db: Db): Promise<SitemapUrl[]> {
  const [day, teardowns] = await Promise.all([
    dataDay(db),
    db.all<{ slug: string; published_at: string; seen: string | null; r2_key: string | null }>(
      `SELECT td.slug, td.published_at, s.last_seen AS seen,
         (SELECT sh.r2_key FROM screenshots sh
          WHERE sh.store_id = td.store_id AND sh.is_current = 1 AND sh.is_placeholder = 0
            AND sh.page_type = 'home' AND sh.device = 'desktop' LIMIT 1) AS r2_key
       FROM teardowns td JOIN stores s ON s.id = td.store_id AND s.status = 'active'
       WHERE td.published_at IS NOT NULL ORDER BY td.published_at DESC, td.slug`,
    ),
  ]);
  return [
    ...[...DATA_PATHS, ...(PRO_ENABLED ? ['/pro'] : [])].map((path) => ({ path, lastmod: day })),
    // Guides carry live numbers, so they change with the data as well as with their text.
    ...GUIDES.map((g) => ({ path: guideHref(g.slug), lastmod: latest(day, g.updated) })),
    ...teardowns.map((t) => ({
      path: hrefs.teardown(t.slug),
      lastmod: latest(t.published_at, t.seen),
      images: t.r2_key ? [`/media/${topThumbKey(t.r2_key)}`] : [],
    })),
    ...DOC_PATHS.map((path) => ({ path, lastmod: LEGAL_UPDATED })),
    ...PLAIN_PATHS.map((path) => ({ path })),
  ];
}

/** Industry hubs, then every store with pages to show (the others are noindex). */
async function storeUrls(db: Db): Promise<SitemapUrl[]> {
  const [industries, stores] = await Promise.all([
    db.all<{ slug: string; day: string }>(
      `SELECT category_slug AS slug, MAX(last_seen) AS day FROM stores
       WHERE is_curated = 1 AND is_captured = 1 AND status = 'active' AND category_slug IS NOT NULL
       GROUP BY category_slug ORDER BY category_slug`,
    ),
    db.all<{
      domain: string;
      last_seen: string;
      captured_at: string | null;
      r2_key: string | null;
    }>(
      `SELECT st.domain, st.last_seen, MAX(sh.captured_at) AS captured_at,
         MAX(CASE WHEN sh.page_type = 'home' AND sh.device = 'desktop' AND sh.is_placeholder = 0
           THEN sh.r2_key END) AS r2_key
       FROM stores st JOIN screenshots sh ON sh.store_id = st.id AND sh.is_current = 1
       WHERE st.status = 'active'
       GROUP BY st.id ORDER BY st.tranco_rank IS NULL, st.tranco_rank, st.domain`,
    ),
  ]);
  return [
    ...industries.map((i) => ({ path: hrefs.storeCategory(i.slug), lastmod: isoDay(i.day) })),
    // An alias domain redirects to the store we keep.
    ...stores
      .filter((s) => !canonicalStoreDomain(s.domain))
      .map((s) => ({
        path: hrefs.store(s.domain),
        lastmod: latest(s.last_seen, s.captured_at),
        images: s.r2_key ? [`/media/${topThumbKey(s.r2_key)}`] : [],
      })),
  ];
}

/**
 * "Best themes for <industry>" and "best apps for <industry>": industries with enough hand-picked
 * stores, for themes only those on a theme we have a profile for.
 */
const industriesWith = (db: Db, kind: 'themes' | 'apps') =>
  db.all<{ slug: string }>(
    `SELECT s.category_slug AS slug FROM stores s ${
      kind === 'themes'
        ? "JOIN themes t ON t.id = s.current_theme_id AND t.status = 'active' AND s.current_theme_is_custom = 0"
        : ''
    }
     WHERE s.is_curated = 1 AND s.status = 'active' AND s.category_slug IS NOT NULL
     GROUP BY s.category_slug
     HAVING COUNT(*) >= ${kind === 'themes' ? MIN_INDUSTRY_THEME_STORES : MIN_INDUSTRY_APP_STORES}
     ORDER BY COUNT(*) DESC, s.category_slug`,
  );

/** Theme pages and their galleries, with the home pages of the stores that run them. */
async function themeUrls(db: Db): Promise<SitemapUrl[]> {
  const [day, themes, shots, industries] = await Promise.all([
    dataDay(db),
    db.all<{ slug: string; checked: string | null; picked: number; captured: number }>(
      `SELECT t.slug, t.store_checked_at AS checked, COUNT(st.id) AS picked,
         COALESCE(SUM(st.is_captured), 0) AS captured
       FROM themes t LEFT JOIN stores st
         ON st.current_theme_id = t.id AND st.is_curated = 1 AND st.status = 'active'
       WHERE t.status = 'active' GROUP BY t.id ORDER BY t.slug`,
    ),
    db.all<{ slug: string; r2_key: string }>(
      `SELECT slug, r2_key FROM (
         SELECT t.slug, sh.r2_key,
           ROW_NUMBER() OVER (PARTITION BY t.id
             ORDER BY st.tranco_rank IS NULL, st.tranco_rank, st.domain) AS place
         FROM themes t
         JOIN stores st ON st.current_theme_id = t.id AND st.is_curated = 1 AND st.status = 'active'
         JOIN screenshots sh ON sh.store_id = st.id AND sh.is_current = 1 AND sh.is_placeholder = 0
           AND sh.page_type = 'home' AND sh.device = 'desktop' AND sh.r2_key IS NOT NULL
         WHERE t.status = 'active'
       ) WHERE place <= 12 ORDER BY slug, place`,
    ),
    industriesWith(db, 'themes'),
  ]);
  const pages = themes.flatMap((t) => {
    const gallery = t.captured > 0 && t.picked >= MIN_GALLERY_STORES;
    const images = shots
      .filter((s) => s.slug === t.slug)
      .map((s) => `/media/${topThumbKey(s.r2_key)}`);
    return [
      {
        path: hrefs.theme(t.slug),
        lastmod: latest(day, t.checked),
        images: gallery ? images.slice(0, 3) : images,
      },
      ...(gallery ? [{ path: `${hrefs.theme(t.slug)}/stores`, lastmod: day, images }] : []),
    ];
  });
  return [...industries.map((i) => ({ path: `/themes/for/${i.slug}`, lastmod: day })), ...pages];
}

/** App categories with enough to compare, industries, then every app we saw and its stores. */
async function appUrls(db: Db): Promise<SitemapUrl[]> {
  const [day, categories, apps, industries] = await Promise.all([
    dataDay(db),
    db.all<{ slug: string }>(
      `SELECT ac.slug FROM app_categories ac
       WHERE (SELECT COUNT(*) FROM apps a WHERE a.category_id = ac.id AND a.status = 'active') >= ${MIN_CATEGORY_APPS}
         AND (SELECT COUNT(DISTINCT sa.store_id) FROM store_apps sa
              JOIN apps a ON a.id = sa.app_id AND a.category_id = ac.id AND a.status = 'active'
              JOIN stores s ON s.id = sa.store_id AND s.status = 'active'
              WHERE sa.removed_at IS NULL) >= ${MIN_CATEGORY_STORES}
       ORDER BY ac.position, ac.slug`,
    ),
    db.all<{ slug: string; checked_on: string | null; stores: number; captured: number }>(
      `SELECT a.slug, a.checked_on, st.store_count AS stores,
         EXISTS (SELECT 1 FROM store_apps sa JOIN stores s ON s.id = sa.store_id
           WHERE sa.app_id = a.id AND sa.removed_at IS NULL AND s.status = 'active'
             AND s.is_curated = 1 AND s.is_captured = 1) AS captured
       FROM apps a JOIN app_stats st ON st.app_id = a.id
       WHERE a.status = 'active' AND st.store_count > 0
       ORDER BY st.store_count DESC, a.slug`,
    ),
    industriesWith(db, 'apps'),
  ]);
  return [
    ...categories
      .filter((c) => !(c.slug in MOVED_APP_CATEGORIES))
      .map((c) => ({ path: hrefs.appCategory(c.slug), lastmod: day })),
    ...industries.map((i) => ({ path: `/apps/for/${i.slug}`, lastmod: day })),
    ...apps.flatMap((a) => [
      { path: hrefs.app(a.slug), lastmod: latest(day, a.checked_on) },
      ...(a.captured && a.stores >= MIN_APP_GALLERY_STORES
        ? [{ path: `${hrefs.app(a.slug)}/stores`, lastmod: day }]
        : []),
    ]),
  ];
}

/** Comparisons and alternatives. */
async function compareUrls(db: Db): Promise<SitemapUrl[]> {
  const [day, comparisons, apps, themes] = await Promise.all([
    dataDay(db),
    db.all<{ slug: string }>('SELECT slug FROM comparisons ORDER BY position, id'),
    db.all<{ slug: string }>(
      `SELECT a.slug FROM apps a JOIN app_stats st ON st.app_id = a.id
       WHERE a.status = 'active' AND st.store_count >= ${MIN_ALTERNATIVES_STORES}
         AND EXISTS (
           SELECT 1 FROM apps o
           WHERE o.category_id = a.category_id AND o.id <> a.id AND o.status = 'active'
         )
       ORDER BY st.store_count DESC, a.slug`,
    ),
    db.all<{ slug: string }>(
      `SELECT t.slug FROM themes t
       WHERE t.status = 'active'
         AND EXISTS (
           SELECT 1 FROM themes o
           WHERE o.id <> t.id AND o.status = 'active'
             AND (
               o.vendor_slug = t.vendor_slug
               OR o.price_cents = t.price_cents
               OR (
                 o.price_cents > 0 AND t.price_cents > 0
                 AND abs(o.price_cents - t.price_cents) <= 0.2 * max(o.price_cents, t.price_cents)
               )
             )
         )
       ORDER BY t.slug`,
    ),
  ]);
  return [
    ...comparisons.map((c) => ({ path: hrefs.compare(c.slug), lastmod: day })),
    ...[...apps, ...themes].map((x) => ({ path: hrefs.alternatives(x.slug), lastmod: day })),
  ];
}

/**
 * Section type pages with the crops on their first screenful, so image search can find them.
 * Single examples (/sections/<type>/<id>) are noindex and stay out.
 */
async function sectionUrls(db: Db): Promise<SitemapUrl[]> {
  const rows = await db.all<{ type: string; r2_key: string | null; lastmod: string | null }>(
    `WITH shown AS (
       SELECT s.section_type AS type, s.r2_key_crop AS r2_key, s.is_featured, s.device,
         s.design_score, s.id, COALESCE(sh.captured_at, st.last_seen) AS day,
         -- One section per store, so a page of many alike does not fill the list.
         ROW_NUMBER() OVER (PARTITION BY s.section_type, s.store_id ORDER BY s.device, s.id) AS nth
       FROM sections s
       JOIN screenshots sh ON sh.id = s.screenshot_id AND sh.is_current = 1 AND sh.is_placeholder = 0
       JOIN stores st ON st.id = s.store_id AND st.status = 'active'
       WHERE s.is_current = 1 AND s.is_hidden = 0
     )
     SELECT type, r2_key, lastmod FROM (
       SELECT type, r2_key, MAX(day) OVER (PARTITION BY type) AS lastmod,
         ROW_NUMBER() OVER (PARTITION BY type
           ORDER BY is_featured DESC, device, design_score DESC, id) AS place,
         COUNT(*) OVER (PARTITION BY type) AS stores
       FROM shown WHERE nth = 1
     ) WHERE place <= 24 AND stores >= ${MIN_TYPE_STORES}
     ORDER BY type, place`,
  );
  const types = new Map<string, typeof rows>();
  for (const r of rows) types.set(r.type, [...(types.get(r.type) ?? []), r]);
  return [...types].map(([type, crops]) => ({
    path: hrefs.sectionType(type as SectionType),
    lastmod: isoDay(crops[0]?.lastmod),
    images: crops.flatMap((c) => (c.r2_key ? [`/media/${c.r2_key}`] : [])),
  }));
}

const SITEMAPS = {
  core: coreUrls,
  stores: storeUrls,
  themes: themeUrls,
  apps: appUrls,
  compare: compareUrls,
  sections: sectionUrls,
} as const;
export type SitemapName = keyof typeof SITEMAPS;
export const SITEMAP_NAMES = Object.keys(SITEMAPS) as SitemapName[];
export const isSitemapName = (name: string): name is SitemapName => Object.hasOwn(SITEMAPS, name);

export async function buildSitemap(db: Db, name: SitemapName, origin: string): Promise<string> {
  return renderUrlSet(origin, await SITEMAPS[name](db));
}

export async function buildSitemapIndex(db: Db, origin: string): Promise<string> {
  const base = origin.replace(/\/$/, '');
  const day = await dataDay(db);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...SITEMAP_NAMES.map(
      (name) =>
        `  <sitemap><loc>${xmlEscape(`${base}/sitemaps/${name}.xml`)}</loc>${day ? `<lastmod>${day}</lastmod>` : ''}</sitemap>`,
    ),
    '</sitemapindex>',
    '',
  ].join('\n');
}
