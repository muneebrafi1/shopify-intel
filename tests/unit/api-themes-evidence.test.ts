/** What the theme finder and theme pages stand on: industries, evidence, app jobs, feature gap. */
import { afterAll, describe, expect, it } from 'vitest';
import { ApiError } from '../../src/server/api/v1/errors.ts';
import { get, setup } from './helpers/db.ts';
import { CURATED } from './helpers/counts.ts';

const { db, api, http } = setup();
afterAll(() => db.close());

const countOn = async (theme: string, category: string) =>
  (await db.first<{ n: number }>(
    `SELECT COUNT(*) AS n FROM stores s JOIN themes t ON t.id = s.current_theme_id
     WHERE s.status = 'active' AND s.is_curated = 1 AND s.current_theme_is_custom = 0
       AND t.slug = ? AND s.category_slug = ?`,
    [theme, category],
  ))!.n;

describe('listThemes industries', () => {
  it('lists the industries of each theme, most stores first', async () => {
    const { data } = await api.listThemes({ limit: 100 });
    const prestige = data.items.find((t) => t.slug === 'prestige')!;
    expect(prestige.evidence).toBeUndefined();
    expect(prestige.industries.length).toBeGreaterThan(0);
    const counts = prestige.industries.map((i) => i.stores);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    for (const i of prestige.industries) {
      expect(i.stores).toBe(await countOn('prestige', i.slug));
      expect(i.stores).toBeLessThanOrEqual(i.of);
    }
    expect(prestige.reviews?.count).toBeGreaterThan(0);
  });
});

describe('listThemes evidence', () => {
  it('ranks by use in the industry and shows only its stores', async () => {
    const { data, meta } = await api.listThemes({ category: 'jewelry', limit: 100 });
    // Every theme is returned, the ones no jewelry store runs last.
    expect(meta.pagination?.total).toBe(data.items.length);
    const used = data.items.map((t) => t.evidence!.stores);
    expect(used).toEqual([...used].sort((a, b) => b - a));
    for (const t of data.items) {
      const e = t.evidence!;
      expect(e.category?.slug).toBe('jewelry');
      expect(e.stores).toBe(await countOn(t.slug, 'jewelry'));
      expect(e.examples.length).toBeLessThanOrEqual(Math.min(6, e.stores));
      for (const x of e.examples) {
        expect(x.category?.slug).toBe('jewelry');
        expect(x.desktop?.page_type).toBe('home');
      }
      for (const a of e.top_apps) expect(a.stores).toBeLessThanOrEqual(e.stores);
    }
  });

  it('shows one store per industry when no industry is given', async () => {
    const { data } = await api.listThemes({ evidence: true, limit: 100, facets: false });
    const dawn = data.items.find((t) => t.slug === 'dawn')!;
    const e = dawn.evidence!;
    expect(e.category).toBeNull();
    expect(e.of).toBe(CURATED);
    expect(e.share).toBe(e.overall_share);
    const industries = e.examples.map((x) => x.category?.slug);
    expect(new Set(industries).size).toBe(industries.length);
    expect(e.features).toContain('Quick buy');
  });

  it('404s for an unknown industry and rejects a malformed one', async () => {
    await expect(api.listThemes({ category: 'nope' })).rejects.toBeInstanceOf(ApiError);
    expect((await get(http, '/api/v1/themes?category=nope')).status).toBe(404);
    expect((await get(http, '/api/v1/themes?category=NOPE!')).status).toBe(400);
  });
});

describe('getTheme', () => {
  it('says what its stores add with apps, by job', async () => {
    const { data } = await api.getTheme({ slug: 'prestige' });
    const reviews = data.app_jobs.find((j) => j.category.slug === 'reviews')!;
    const row = await db.first<{ n: number }>(
      `SELECT COUNT(DISTINCT s.id) AS n FROM store_apps sa
       JOIN stores s ON s.id = sa.store_id AND s.status = 'active'
       JOIN themes t ON t.id = s.current_theme_id AND t.slug = 'prestige'
       JOIN apps a ON a.id = sa.app_id AND a.status = 'active'
       JOIN app_categories c ON c.id = a.category_id AND c.slug = 'reviews'
       WHERE sa.removed_at IS NULL`,
    );
    expect(reviews.stores).toBe(row?.n);
    for (const j of data.app_jobs) {
      expect(j.apps.length).toBeGreaterThan(0);
      expect(j.apps.length).toBeLessThanOrEqual(3);
      for (const a of j.apps) {
        expect(a.app.category?.slug).toBe(j.category.slug);
        expect(a.stores).toBeLessThanOrEqual(j.stores);
      }
    }
    expect(data.top_apps.length).toBeLessThanOrEqual(12);
    expect(data.apps_per_store.median).toBeGreaterThan(0);
  });

  it('compares a paid theme with the most used free one, and the other way round', async () => {
    const paid = (await api.getTheme({ slug: 'prestige' })).data;
    expect(paid.feature_gap?.theme.slug).toBe('dawn');
    expect(paid.feature_gap?.only_here).toContain('Sticky cart');
    const listed = paid.theme_store!.features.flatMap((g) => g.items);
    for (const f of paid.feature_gap!.only_here) expect(listed).toContain(f);
    for (const f of paid.feature_gap!.only_there) expect(listed).not.toContain(f);
    const free = (await api.getTheme({ slug: 'dawn' })).data;
    expect(free.feature_gap?.price.is_free).toBe(false);
  });
});
