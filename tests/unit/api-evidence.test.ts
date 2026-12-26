import { afterAll, describe, expect, it } from 'vitest';
import { SECTION_TYPES } from '../../src/lib/taxonomy.ts';
import { opening } from '../../src/server/repo/page-anatomy.ts';
import { get, setup } from './helpers/db.ts';
import { CURATED } from './helpers/counts.ts';

const { db, api, http } = setup();
afterAll(() => db.close());

describe('page anatomy', () => {
  it('counts each store once per section type and orders sections down the page', async () => {
    const { data } = await api.getPageAnatomy({ page_type: 'home', device: 'desktop' });
    expect(data.sample.pages).toBe(CURATED);
    expect(data.sample.whole_page).toBe(true);
    const positions = data.sections.map((s) => s.position);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(data.sections[data.sections.length - 1]?.type.slug).toBe('footer');
    for (const s of data.sections) {
      expect(s.pages).toBeLessThanOrEqual(data.sample.pages);
      expect(s.share).toBeCloseTo(s.pages / data.sample.pages, 3);
      expect(s.examples).toEqual([]);
    }
    const hero = data.sections.find((s) => s.type.slug === 'hero');
    const row = await db.first<{ n: number }>(
      `SELECT COUNT(DISTINCT s.store_id) AS n FROM sections s
       JOIN stores st ON st.id = s.store_id AND st.is_curated = 1 AND st.status = 'active'
       WHERE s.page_type = 'home' AND s.device = 'desktop' AND s.section_type = 'hero'
         AND s.is_current = 1`,
    );
    expect(hero?.pages).toBe(row?.n);
  });

  it('names real openings and outlines whole pages', async () => {
    const { data } = await api.getPageAnatomy({ page_type: 'product', device: 'mobile' });
    expect(data.openings.length).toBeGreaterThan(0);
    const counts = data.openings.map((o) => o.pages);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    for (const o of data.openings) {
      expect(o.types).toHaveLength(3);
      for (const t of o.types) expect(['header', 'footer', 'breadcrumbs']).not.toContain(t.slug);
    }
    expect(data.outlines.length).toBeGreaterThan(0);
    for (const page of data.outlines) {
      expect(page.height).toBeGreaterThanOrEqual(2400);
      const tops = page.sections.map((s) => s.y);
      expect(tops).toEqual([...tops].sort((a, b) => a - b));
      expect(page.sections.some((s) => s.type.slug === 'footer')).toBe(true);
    }
  });

  it('returns example crops of the asked page and type, one per store', async () => {
    const { data } = await api.getPageAnatomy({ page_type: 'home', examples: 3 });
    const known = new Set<string>(SECTION_TYPES.map((t) => t.slug));
    for (const s of data.sections) {
      expect(known.has(s.type.slug)).toBe(true);
      expect(s.examples.length).toBeLessThanOrEqual(3);
      expect(new Set(s.examples.map((e) => e.store.domain)).size).toBe(s.examples.length);
      for (const e of s.examples) {
        expect(e.type.slug).toBe(s.type.slug);
        expect(e.page_type).toBe('home');
        expect(e.device).toBe('desktop');
      }
    }
  });

  it('puts preferred stores first and refuses anything but a domain', async () => {
    const prefer = ['youngla.com', 'thesill.com'];
    const { data } = await api.getPageAnatomy({ page_type: 'product', examples: 3, prefer });
    const box = data.sections.find((s) => s.type.slug === 'buy-box');
    expect(
      box?.examples
        .slice(0, 2)
        .map((e) => e.store.domain)
        .sort(),
    ).toEqual([...prefer].sort());
    await expect(api.getPageAnatomy({ examples: 1, prefer: ["x' OR 1"] })).rejects.toMatchObject({
      status: 400,
    });
  });

  it('never counts planned layouts', async () => {
    const own = setup();
    own.db.raw.exec(`UPDATE sections SET is_placeholder = 1`);
    const { data } = await own.api.getPageAnatomy({});
    expect(data.sample.pages).toBe(0);
    expect(data.sections).toEqual([]);
    own.db.close();
  });

  it('reads an opening as the first three different sections under the header', () => {
    expect(
      opening(['announcement-bar', 'header', 'hero', 'hero', 'logo-list', 'hero', 'footer']),
    ).toEqual(['hero', 'logo-list', 'hero']);
    expect(opening(['header', 'hero', 'footer'])).toEqual(['hero']);
  });
});

describe('industry stacks', () => {
  it('splits every hand-picked store into one kind of theme', async () => {
    const { data } = await api.listIndustryStacks();
    expect(data.sample.stores).toBe(CURATED);
    expect(data.sample.scanned_from <= data.sample.scanned_to).toBe(true);
    for (const s of [data.overall, ...data.industries]) {
      const { free, paid, other_named, one_off, undetected } = s.themes;
      expect(free + paid + other_named + one_off + undetected).toBe(s.stores);
      expect(s.jobs.map((j) => j.category.slug)).toEqual(
        data.overall.jobs.map((j) => j.category.slug),
      );
    }
    expect(data.app_counts.reduce((n, c) => n + c.stores, 0)).toBe(CURATED);
  });

  it('agrees with getInsights, overall and for one industry', async () => {
    const [{ data }, { data: all }, { data: beauty }] = await Promise.all([
      api.listIndustryStacks(),
      api.getInsights(),
      api.getInsights({ category: 'beauty' }),
    ]);
    const pairs = [
      { stack: data.overall, insights: all },
      { stack: data.industries.find((i) => i.industry?.slug === 'beauty')!, insights: beauty },
    ];
    for (const { stack, insights } of pairs) {
      expect(stack.stores).toBe(insights.sample.stores);
      expect(stack.apps_median).toBe(insights.apps_per_store.median);
      expect(stack.themes.free).toBe(insights.themes.free);
      if (stack.themes.free) expect(stack.themes.free_apps_median).toBeGreaterThan(0);
      for (const job of insights.jobs) {
        const same = stack.jobs.find((j) => j.category.slug === job.category.slug);
        expect(same?.share).toBe(job.share);
        expect(same?.several).toBeLessThanOrEqual(job.stores);
        expect(same?.apps[0]?.stores).toBe(job.apps[0]?.stores);
      }
    }
  });

  it('is served over HTTP', async () => {
    expect((await get(http, '/api/v1/insights/industries')).status).toBe(200);
    expect((await get(http, '/api/v1/page-anatomy?page_type=product')).status).toBe(200);
    expect((await get(http, '/api/v1/page-anatomy?page_type=nope')).status).toBe(400);
  });
});
