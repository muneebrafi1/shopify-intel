import { afterAll, describe, expect, it } from 'vitest';
import { ApiError } from '../../src/server/api/v1/errors.ts';
import { get, setup } from './helpers/db.ts';
import { CURATED, SCANNED } from './helpers/counts.ts';

const { db, api, http } = setup();
afterAll(() => db.close());

const count = async (sql: string, ...params: (string | number)[]) =>
  (await db.first<{ n: number }>(sql, params))?.n ?? 0;
const RUNNING = `FROM store_apps sa JOIN stores s ON s.id = sa.store_id AND s.status = 'active'
  JOIN apps a ON a.id = sa.app_id AND a.status = 'active'
  JOIN app_categories c ON c.id = a.category_id WHERE sa.removed_at IS NULL`;

describe('getAppCategory', () => {
  it('counts stores with one app or several for the job', async () => {
    const { data } = await api.getAppCategory({ slug: 'reviews' });
    expect(data.category).toEqual({
      slug: 'reviews',
      name: 'Reviews',
      href: '/apps/categories/reviews',
    });
    expect(data.denominator).toBe(SCANNED);
    expect(data.stores).toBe(
      await count(`SELECT COUNT(DISTINCT s.id) AS n ${RUNNING} AND c.slug = 'reviews'`),
    );
    expect(data.several).toBe(
      await count(
        `SELECT COUNT(*) AS n FROM (SELECT s.id ${RUNNING} AND c.slug = 'reviews'
         GROUP BY s.id HAVING COUNT(DISTINCT a.id) > 1)`,
      ),
    );
    expect(data.several).toBeLessThan(data.stores);
    // The same reach as the category list.
    const list = await api.listAppCategories();
    expect(list.data.items.find((c) => c.slug === 'reviews')?.store_count).toBe(data.stores);
  });

  it('says what each industry of hand-picked stores chose', async () => {
    const { data } = await api.getAppCategory({ slug: 'reviews' });
    const sizes = data.industries.map((i) => i.sample);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(CURATED);
    const jewelry = data.industries.find((i) => i.industry.slug === 'jewelry');
    const lead = jewelry?.apps[0];
    expect(jewelry?.industry.href).toBe('/stores/category/jewelry');
    expect(lead?.stores).toBe(
      await count(
        `SELECT COUNT(DISTINCT s.id) AS n ${RUNNING} AND a.slug = ? AND s.is_curated = 1
         AND s.category_slug = 'jewelry'`,
        lead?.app.slug ?? '',
      ),
    );
    for (const i of data.industries) {
      expect(i.stores).toBeLessThanOrEqual(i.sample);
      expect(i.apps.length).toBeLessThanOrEqual(3);
      const n = i.apps.map((a) => a.stores);
      expect(n).toEqual([...n].sort((a, b) => b - a));
      for (const a of i.apps) expect(a.stores).toBeLessThanOrEqual(i.stores);
    }
  });

  it('lists only free plans a live store can stay on', async () => {
    const cats = (await api.listAppCategories()).data.items;
    let plans = 0;
    for (const c of cats) {
      const { data } = await api.getAppCategory({ slug: c.slug });
      const apps = new Map(
        (await api.listApps({ category: c.slug, limit: 100, facets: false })).data.items.map(
          (a) => [a.slug, a],
        ),
      );
      for (const p of data.free_plans) {
        plans += 1;
        expect(p.name).not.toMatch(/develop|trial|partner/i);
        expect(apps.get(p.app_slug)?.pricing.free_to_install, p.app_slug).toBe(false);
      }
    }
    expect(plans).toBeGreaterThan(20);
  });

  it('404s for an unknown category, over HTTP too', async () => {
    await expect(api.getAppCategory({ slug: 'nope' })).rejects.toBeInstanceOf(ApiError);
    expect((await get(http, '/api/v1/app-categories/nope')).status).toBe(404);
    expect((await get(http, '/api/v1/app-categories/reviews')).status).toBe(200);
  });
});

describe('free to install', () => {
  it('tells a listing without a free plan from one with it', async () => {
    const { data } = await api.listApps({ slugs: ['attentive', 'judgeme', 'klaviyo'] });
    const by = new Map(data.items.map((a) => [a.slug, a.pricing]));
    expect(by.get('attentive')).toMatchObject({ free_plan: true, free_to_install: true });
    expect(by.get('judgeme')).toMatchObject({ free_plan: true, free_to_install: false });
    // Listed as "Free to install", but it is a named free plan next to paid ones.
    expect(by.get('klaviyo')).toMatchObject({ free_plan: true, free_to_install: false });
  });
});

describe('getAppUsage', () => {
  it('ranks industries by share of their hand-picked stores', async () => {
    const { data } = await api.getAppUsage({ slug: 'judgeme' });
    const shares = data.industries.map((i) => i.share);
    expect(shares).toEqual([...shares].sort((a, b) => b - a));
    // The same count as everywhere else; a few stores have no industry.
    const listed = (await api.getApp({ slug: 'judgeme', stores_limit: 0 })).data.app.usage;
    expect(data).toMatchObject({ sample: SCANNED, stores: listed.stores, share: listed.share });
    expect(data.industries.reduce((n, i) => n + i.stores, 0)).toBeLessThanOrEqual(data.stores);
    expect(data.share).toBeCloseTo(data.stores / data.sample, 3);
    const first = data.industries[0]!;
    expect(first.stores).toBe(
      await count(
        `SELECT COUNT(DISTINCT s.id) AS n ${RUNNING} AND a.slug = 'judgeme' AND s.is_curated = 1
         AND s.category_slug = ?`,
        first.industry.slug,
      ),
    );
  });

  it('counts pages from real captures only, never from planned layouts', async () => {
    // The test catalogue is a post-capture one: every section counts (see helpers/db.ts).
    const before = (await api.getAppUsage({ slug: 'judgeme' })).data.pages;
    const product = before.find((p) => p.page_type === 'product');
    expect(before[0]).toBe(product); // most stores first
    expect(product?.stores).toBe(
      await count(
        `SELECT COUNT(DISTINCT s.store_id) AS n FROM sections s JOIN apps a ON a.id = s.app_id
         JOIN stores st ON st.id = s.store_id AND st.status = 'active'
         WHERE a.slug = 'judgeme' AND s.is_current = 1 AND s.page_type = 'product'`,
      ),
    );
    await db.run(
      `UPDATE sections SET is_placeholder = 1 WHERE page_type = 'product'
       AND app_id = (SELECT id FROM apps WHERE slug = 'judgeme')`,
    );
    const after = (await api.getAppUsage({ slug: 'judgeme' })).data.pages;
    expect(after).toEqual(before.filter((p) => p.page_type !== 'product'));
  });

  it('resolves aliases and 404s for unknown apps', async () => {
    expect((await api.getAppUsage({ slug: 'boldupsell' })).data.app_slug).toBe('product-upsell');
    await expect(api.getAppUsage({ slug: 'nope' })).rejects.toBeInstanceOf(ApiError);
  });
});
