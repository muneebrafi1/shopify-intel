import { describe, expect, it } from 'vitest';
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
       WHERE is_current = 1 AND id IN (SELECT screenshot_id FROM sections LIMIT ?)`,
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

  it('builds the sections sitemap for current sections on active stores only', async () => {
    const db = seededDb();
    try {
      await markCaptured(db);
      const xml = await buildSectionsSitemap(db, ORIGIN);
      const locs = extractLocs(xml);
      expect(locs.length).toBeGreaterThan(100);
      expect(
        locs.every((u) => /^https:\/\/vitrine\.example\/sections\/[a-z-]+\/\d+$/.test(u)),
      ).toBe(true);
      const sample = await db.first<{ id: number; section_type: string; store_id: number }>(
        `SELECT s.id, s.section_type, s.store_id FROM sections s
         JOIN screenshots sh ON sh.id = s.screenshot_id AND sh.is_current = 1 AND sh.is_placeholder = 0
         JOIN stores st ON st.id = s.store_id AND st.status = 'active'
         LIMIT 1`,
      );
      expect(sample).not.toBeNull();
      const target = `${ORIGIN}/sections/${sample!.section_type}/${sample!.id}`;
      expect(locs).toContain(target);

      await db.run("UPDATE stores SET status = 'opted_out' WHERE id = ?", [sample!.store_id]);
      const after = extractLocs(await buildSectionsSitemap(db, ORIGIN));
      expect(after).not.toContain(target);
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
         WHERE id IN (SELECT screenshot_id FROM sections WHERE section_type = 'hero' LIMIT 3)`,
      );
      const after = extractLocs(await buildCoreSitemap(db, ORIGIN));
      expect(after).toContain(`${ORIGIN}/sections/hero`);
    } finally {
      db.close();
    }
  });
});
