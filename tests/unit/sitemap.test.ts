import { describe, expect, it } from 'vitest';
import { GUIDES } from '../../src/components/guides/registry.ts';
import {
  buildCoreSitemap,
  buildSectionsSitemap,
  buildSitemapIndex,
} from '../../src/server/repo/sitemap.ts';
import { seededDb } from './helpers/db.ts';

const ORIGIN = 'https://vitrine.example';
const extractLocs = (xml: string): string[] =>
  [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);

describe('XML sitemaps', () => {
  it('lists niche and theme galleries only once a curated store in them is captured', async () => {
    const db = seededDb();
    try {
      const before = extractLocs(await buildCoreSitemap(db, ORIGIN));
      expect(before.filter((l) => l.includes('/stores/category/'))).toEqual([]);
      expect(before.filter((l) => l.endsWith('/stores') && l.includes('/themes/'))).toEqual([]);
      await db.run(`UPDATE stores SET is_captured = 1 WHERE domain = 'youngla.com'`);
      const row = await db.first<{ category_slug: string; theme: string }>(
        `SELECT s.category_slug, t.slug AS theme FROM stores s JOIN themes t ON t.id = s.current_theme_id
         WHERE s.domain = 'youngla.com'`,
      );
      const locs = extractLocs(await buildCoreSitemap(db, ORIGIN));
      expect(locs).toContain(`${ORIGIN}/stores/category/${row!.category_slug}`);
      expect(locs).toContain(`${ORIGIN}/themes/${row!.theme}/stores`);
    } finally {
      db.close();
    }
  });

  it('builds a sitemap index pointing at core and sections sitemaps', async () => {
    const db = seededDb();
    try {
      const xml = await buildSitemapIndex(db, ORIGIN);
      expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
      expect(extractLocs(xml)).toEqual([
        `${ORIGIN}/sitemaps/core.xml`,
        `${ORIGIN}/sitemaps/sections.xml`,
      ]);
      expect(xml).toContain('<lastmod>2026-11-17</lastmod>');
    } finally {
      db.close();
    }
  });

  async function markCaptured(db: ReturnType<typeof seededDb>, limit = 150) {
    // The seed plans many sections as placeholders. Sitemap entries are for real captures only.
    await db.run(
      `UPDATE screenshots SET is_placeholder = 0
       WHERE is_current = 1 AND id IN (SELECT DISTINCT screenshot_id FROM sections LIMIT ?)`,
      [limit],
    );
  }

  it('includes indexable core routes and excludes noindex, private and detected-only stores', async () => {
    const db = seededDb();
    try {
      await markCaptured(db);
      const xml = await buildCoreSitemap(db, ORIGIN);
      const locs = extractLocs(xml);
      expect(new Set(locs).size).toBe(locs.length);
      expect(locs).toContain(`${ORIGIN}/`);
      expect(locs).not.toContain(`${ORIGIN}/pro`); // the site is open: no pricing page until PUBLIC_PRO_ENABLED
      expect(locs).toContain(`${ORIGIN}/stores/youngla.com`);
      expect(locs).toContain(`${ORIGIN}/themes/dawn`);
      expect(locs).toContain(`${ORIGIN}/apps/klaviyo`);
      expect(locs).toContain(`${ORIGIN}/apps/categories/reviews`);
      expect(locs).toContain(`${ORIGIN}/sections/hero`);
      expect(locs).toContain(`${ORIGIN}/teardowns/youngla`);
      expect(locs).toContain(`${ORIGIN}/guides`);
      for (const g of GUIDES) expect(locs).toContain(`${ORIGIN}/guides/${g.slug}`);
      expect(locs).toContain(`${ORIGIN}/compare/judgeme-vs-yotpo`);
      expect(locs).toContain(`${ORIGIN}/alternatives/klaviyo`);

      for (const excluded of ['/admin', '/account', '/search', '/sign-in', '/design-system']) {
        expect(locs).not.toContain(`${ORIGIN}${excluded}`);
      }

      // Detected-only stores (without screenshots) have noindex on /stores/<domain> and stay out.
      const uncaptured = await db.first<{ domain: string }>(
        `SELECT domain FROM stores WHERE status = 'active'
           AND NOT EXISTS (SELECT 1 FROM screenshots sh WHERE sh.store_id = stores.id AND sh.is_current = 1)
         LIMIT 1`,
      );
      expect(uncaptured).not.toBeNull();
      expect(locs).not.toContain(`${ORIGIN}/stores/${uncaptured!.domain}`);

      // Removed stores are excluded too.
      await db.run("UPDATE stores SET status = 'opted_out' WHERE domain = 'youngla.com'");
      const after = extractLocs(await buildCoreSitemap(db, ORIGIN));
      expect(after).not.toContain(`${ORIGIN}/stores/youngla.com`);
    } finally {
      db.close();
    }
  });

  it('lists section type pages with their crops, and never single examples', async () => {
    const db = seededDb();
    try {
      await markCaptured(db);
      await db.run(
        `UPDATE sections SET r2_key_crop = 'crops/' || id || '.webp' WHERE section_type = 'header'`,
      );
      const xml = await buildSectionsSitemap(db, ORIGIN);
      const locs = extractLocs(xml);
      expect(locs).toContain(`${ORIGIN}/sections/header`);
      expect(locs.every((u) => /^https:\/\/vitrine\.example\/sections\/[a-z-]+$/.test(u))).toBe(
        true,
      );
      const images = [...xml.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)].map((m) => m[1]!);
      expect(images.length).toBeGreaterThan(5);
      expect(images.length).toBeLessThanOrEqual(24);

      // A removed store's pictures leave with it.
      const shown = Number(/crops\/(\d+)\.webp/.exec(images[0]!)![1]);
      await db.run(
        "UPDATE stores SET status = 'opted_out' WHERE id = (SELECT store_id FROM sections WHERE id = ?)",
        [shown],
      );
      expect(await buildSectionsSitemap(db, ORIGIN)).not.toContain(`crops/${shown}.webp`);
    } finally {
      db.close();
    }
  });

  it('omits placeholder-only section types from the core sitemap', async () => {
    const db = seededDb();
    try {
      const before = extractLocs(await buildCoreSitemap(db, ORIGIN));
      expect(before).not.toContain(`${ORIGIN}/sections/hero`);
      await db.run(
        `UPDATE screenshots SET is_placeholder = 0
         WHERE id IN (SELECT screenshot_id FROM sections WHERE section_type = 'hero' LIMIT 20)`,
      );
      const after = extractLocs(await buildCoreSitemap(db, ORIGIN));
      expect(after).toContain(`${ORIGIN}/sections/hero`);
    } finally {
      db.close();
    }
  });
});
