import { afterAll, describe, expect, it } from 'vitest';
import { ApiError } from '../../src/server/api/v1/errors.ts';
import { get, setup } from './helpers/db.ts';
import { CURATED } from './helpers/counts.ts';

const { db, api, http } = setup();
afterAll(() => db.close());

describe('insights', () => {
  it('covers every hand-picked store and lists industries largest first', async () => {
    const { data } = await api.getInsights();
    expect(data.industry).toBeNull();
    expect(data.sample.stores).toBe(CURATED);
    expect(data.industries.length).toBeGreaterThan(10);
    const sizes = data.industries.map((i) => i.stores);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(CURATED);
    // Without an industry the sample share and the overall share are the same number.
    for (const j of data.jobs) expect(j.share).toBe(j.overall_share);
  });

  it('describes one industry next to the overall share', async () => {
    const { data } = await api.getInsights({ category: 'jewelry', per_job: 3 });
    expect(data.industry?.slug).toBe('jewelry');
    expect(data.sample.stores).toBe(data.industry?.stores);
    const row = await db.first<{ n: number }>(
      `SELECT COUNT(DISTINCT sa.store_id) AS n FROM store_apps sa
       JOIN stores s ON s.id = sa.store_id AND s.is_curated = 1 AND s.status = 'active'
         AND s.category_slug = 'jewelry'
       JOIN apps a ON a.id = sa.app_id JOIN app_categories c ON c.id = a.category_id
       WHERE sa.removed_at IS NULL AND a.status = 'active' AND c.slug = 'reviews'`,
    );
    const reviews = data.jobs.find((j) => j.category.slug === 'reviews');
    expect(reviews?.stores).toBe(row?.n);
    expect(reviews?.apps.length).toBeLessThanOrEqual(3);
    for (const j of data.jobs) {
      expect(j.stores).toBeLessThanOrEqual(data.sample.stores);
      for (const a of j.apps) expect(a.stores).toBeLessThanOrEqual(j.stores);
    }
    expect(data.themes.free + data.themes.paid).toBeLessThanOrEqual(data.themes.identified);
  });

  it('404s for an unknown industry and rejects a malformed one', async () => {
    await expect(api.getInsights({ category: 'nope' })).rejects.toBeInstanceOf(ApiError);
    expect((await get(http, '/api/v1/insights?category=nope')).status).toBe(404);
    expect((await get(http, '/api/v1/insights?category=NOPE!')).status).toBe(400);
  });
});
