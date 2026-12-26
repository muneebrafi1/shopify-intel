import { describe, expect, it } from 'vitest';
import { GUIDES } from '../../src/components/guides/registry.ts';
import { MIN_TYPE_STORES } from '../../src/lib/section-leads.ts';
import { MIN_APP_GALLERY_STORES, MIN_INDUSTRY_THEME_STORES } from '../../src/lib/seo.ts';
import {
  SITEMAP_NAMES,
  buildSitemap,
  buildSitemapIndex,
  type SitemapName,
} from '../../src/server/repo/sitemap.ts';
import { seededDb } from './helpers/db.ts';

const ORIGIN = 'https://vitrine.example';
type Db = ReturnType<typeof seededDb>;

const paths = (xml: string): string[] =>
  [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!.replace(ORIGIN, ''));
const images = (xml: string): string[] =>
  [...xml.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)].map((m) => m[1]!.replace(ORIGIN, ''));
const read = async (db: Db, name: SitemapName) => paths(await buildSitemap(db, name, ORIGIN));

async function withDb(run: (db: Db) => Promise<void>) {
  const db = seededDb();
  try {
    await run(db);
  } finally {
    db.close();
  }
}

/**
 * The seed plans every page as a placeholder. Turns the pages of `stores` stores that have a
 * section of this type into real captures, as an ingest run would.
 */
const capture = (db: Db, type: string, stores: number) =>
  db.run(
    `UPDATE screenshots SET is_placeholder = 0 WHERE is_current = 1 AND store_id IN (
       SELECT DISTINCT store_id FROM sections WHERE section_type = ? AND is_current = 1
         AND store_id IN (SELECT id FROM stores WHERE status = 'active') LIMIT ?)`,
    [type, stores],
  );

describe('XML sitemaps', () => {
  it('lists every sitemap in the index', () =>
    withDb(async (db) => {
      const xml = await buildSitemapIndex(db, ORIGIN);
      expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
      expect(paths(xml)).toEqual(SITEMAP_NAMES.map((n) => `/sitemaps/${n}.xml`));
      // These two addresses were submitted before the split and must keep working.
      expect(SITEMAP_NAMES).toEqual(expect.arrayContaining(['core', 'sections']));
      expect(xml).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    }));

  it('puts each indexable page in one sitemap, and no private one in any', () =>
    withDb(async (db) => {
      await capture(db, 'hero', MIN_TYPE_STORES);
      const all = (await Promise.all(SITEMAP_NAMES.map((n) => read(db, n)))).flat();
      expect(new Set(all).size).toBe(all.length);
      for (const page of [
        '/',
        '/stores/category',
        '/theme-detector',
        '/theme-finder',
        '/guides',
        ...GUIDES.map((g) => `/guides/${g.slug}`),
        '/teardowns/youngla',
        '/stores/youngla.com',
        '/themes/dawn',
        '/apps/klaviyo',
        '/apps/categories/reviews',
        '/compare/judgeme-vs-yotpo',
        '/alternatives/klaviyo',
        '/sections/hero',
      ])
        expect(all).toContain(page);
      for (const page of ['/admin', '/account', '/search', '/saved', '/sign-in', '/design-system'])
        expect(all).not.toContain(page);
      // The site is open: no pricing page until PUBLIC_PRO_ENABLED.
      expect(all).not.toContain('/pro');
      expect(all.filter((p) => p.includes('?'))).toEqual([]);
    }));

  it('leaves out stores without pages to show, and removed stores', () =>
    withDb(async (db) => {
      const bare = 'skims.com';
      await db.run(
        'UPDATE screenshots SET is_current = 0 WHERE store_id = (SELECT id FROM stores WHERE domain = ?)',
        [bare],
      );
      expect(await read(db, 'stores')).not.toContain(`/stores/${bare}`);
      await db.run("UPDATE stores SET status = 'opted_out' WHERE domain = 'youngla.com'");
      expect(await read(db, 'stores')).not.toContain('/stores/youngla.com');
      expect(await read(db, 'core')).not.toContain('/teardowns/youngla');
    }));

  it('lists industry hubs and theme galleries only with captured stores in them', () =>
    withDb(async (db) => {
      const hubs = async () =>
        (await read(db, 'stores')).filter((p) => p.startsWith('/stores/category/'));
      const galleries = async () => (await read(db, 'themes')).filter((p) => p.endsWith('/stores'));
      expect(await hubs()).toEqual([]);
      expect(await galleries()).toEqual([]);
      await db.run("UPDATE stores SET is_captured = 1 WHERE domain = 'youngla.com'");
      const row = await db.first<{ industry: string; theme: string }>(
        `SELECT s.category_slug AS industry, t.slug AS theme FROM stores s
         JOIN themes t ON t.id = s.current_theme_id WHERE s.domain = 'youngla.com'`,
      );
      expect(await hubs()).toEqual([`/stores/category/${row!.industry}`]);
      expect(await galleries()).toEqual([`/themes/${row!.theme}/stores`]);
    }));

  it('lists industry pages with enough evidence, and app galleries from six captured stores', () =>
    withDb(async (db) => {
      const known = await db.all<{ slug: string; n: number }>(
        `SELECT s.category_slug AS slug, COUNT(*) AS n FROM stores s
         JOIN themes t ON t.id = s.current_theme_id AND t.status = 'active'
         WHERE s.is_curated = 1 AND s.status = 'active' AND s.current_theme_is_custom = 0
           AND s.category_slug IS NOT NULL GROUP BY 1`,
      );
      const enough = known.filter((k) => k.n >= MIN_INDUSTRY_THEME_STORES);
      // The limit means something: some industries pass it and some do not.
      expect(enough.length).toBeGreaterThan(0);
      const pages = async (name: SitemapName, start: string) =>
        (await read(db, name)).filter((p) => p.startsWith(start)).sort();
      expect(await pages('themes', '/themes/for/')).toEqual(
        enough.map((k) => `/themes/for/${k.slug}`).sort(),
      );
      expect(await pages('apps', '/apps/for/')).toContain('/apps/for/jewelry');
      expect(await read(db, 'core')).toEqual(expect.arrayContaining(['/themes/for', '/apps/for']));
      // Fewer stores on a known theme than the limit: the page goes, as its noindex does.
      const slug = enough[0]!.slug;
      await db.run('UPDATE stores SET current_theme_is_custom = 1 WHERE category_slug = ?', [slug]);
      expect(await pages('themes', '/themes/for/')).not.toContain(`/themes/for/${slug}`);

      const galleries = async () => (await read(db, 'apps')).filter((p) => p.endsWith('/stores'));
      expect(await galleries()).toEqual([]);
      await db.run("UPDATE stores SET is_captured = 1 WHERE status = 'active'");
      const found = await galleries();
      expect(found).toContain('/apps/klaviyo/stores');
      const counts = await db.all<{ slug: string; n: number }>(
        `SELECT a.slug, st.store_count AS n FROM apps a JOIN app_stats st ON st.app_id = a.id
         WHERE a.status = 'active'`,
      );
      expect(found).toHaveLength(counts.filter((c) => c.n >= MIN_APP_GALLERY_STORES).length);
    }));

  it('leaves out app categories and alternatives with too little to compare', () =>
    withDb(async (db) => {
      const usage = await db.all<{ slug: string; n: number }>(
        `SELECT a.slug, st.store_count AS n FROM apps a JOIN app_stats st ON st.app_id = a.id
         WHERE a.status = 'active'`,
      );
      const by = new Map(usage.map((a) => [a.slug, a.n]));
      const alternatives = (await read(db, 'compare')).filter((p) =>
        p.startsWith('/alternatives/'),
      );
      const counts = alternatives.flatMap((p) => by.get(p.split('/')[2]!) ?? []);
      expect(counts.length).toBeGreaterThan(50);
      expect(Math.min(...counts)).toBeGreaterThanOrEqual(5);

      expect(await read(db, 'apps')).toContain('/apps/categories/reviews');
      await db.run(
        `UPDATE apps SET status = 'hidden' WHERE id NOT IN (
           SELECT a.id FROM apps a JOIN app_categories c ON c.id = a.category_id
           WHERE c.slug = 'reviews' ORDER BY a.id LIMIT 2)
           AND category_id = (SELECT id FROM app_categories WHERE slug = 'reviews')`,
      );
      expect(await read(db, 'apps')).not.toContain('/apps/categories/reviews');
    }));

  it('shows the pictures of captured stores and drops them with the store', () =>
    withDb(async (db) => {
      await db.run(
        `UPDATE screenshots SET is_placeholder = 0, r2_key = 'shots/youngla.com/home/desktop/x.webp'
         WHERE is_current = 1 AND page_type = 'home' AND device = 'desktop'
           AND store_id = (SELECT id FROM stores WHERE domain = 'youngla.com')`,
      );
      const top = '/media/shots/youngla.com/home/desktop/x.top.webp';
      const shown = async (name: SitemapName) => images(await buildSitemap(db, name, ORIGIN));
      expect(await shown('stores')).toEqual([top]);
      expect(await shown('themes')).toContain(top);
      expect(await shown('core')).toEqual([top]);
      await db.run("UPDATE stores SET status = 'opted_out' WHERE domain = 'youngla.com'");
      expect(await shown('themes')).toEqual([]);
    }));

  it('lists section types with enough captured stores, with crops, and no single example', () =>
    withDb(async (db) => {
      expect(await read(db, 'sections')).toEqual([]);
      await capture(db, 'hero', MIN_TYPE_STORES - 1);
      expect(await read(db, 'sections')).not.toContain('/sections/hero');

      await capture(db, 'hero', 40);
      await db.run(
        `UPDATE sections SET r2_key_crop = 'crops/' || store_id || '/' || id || '.webp'
         WHERE section_type = 'hero'`,
      );
      const xml = await buildSitemap(db, 'sections', ORIGIN);
      expect(paths(xml)).toContain('/sections/hero');
      expect(paths(xml).every((p) => /^\/sections\/[a-z-]+$/.test(p))).toBe(true);
      const crops = images(xml);
      expect(crops.length).toBeGreaterThan(MIN_TYPE_STORES);
      expect(crops.length).toBeLessThanOrEqual(24);
      // One crop per store.
      const stores = crops.map((c) => /crops\/(\d+)\//.exec(c)![1]);
      expect(new Set(stores).size).toBe(stores.length);

      // A removed store's pictures leave with it.
      await db.run("UPDATE stores SET status = 'opted_out' WHERE id = ?", [Number(stores[0])]);
      expect(await buildSitemap(db, 'sections', ORIGIN)).not.toContain(`crops/${stores[0]}/`);
    }));
});
