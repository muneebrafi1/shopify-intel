import { afterAll, describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, setup } from './helpers/db.ts';
import { PLACEHOLDER_SHOTS } from './helpers/counts.ts';

const { db, api } = setup();
/** Every section of a listed store. */
const SECTION_TOTAL = (await db.first<{ n: number }>(
  `SELECT COUNT(*) AS n FROM sections
   WHERE is_current = 1 AND store_id IN (SELECT id FROM stores WHERE status = 'active')`,
))!.n;
afterAll(() => db.close());

describe('sections library', () => {
  it('filters by type and reports facets per filter', async () => {
    const { data, meta } = await api.listSections({ type: 'reviews', limit: 60 });
    expect(data.items.length).toBeGreaterThan(0);
    expect(data.items.every((s) => s.type.slug === 'reviews')).toBe(true);
    expect(data.section_type?.slug).toBe('reviews');
    expect(data.section_type?.app_categories).toContain('Reviews');
    // Type facets ignore the type filter; device facets respect it and count
    // every crop (the list itself keeps one crop per store).
    const devices = data.facets.devices.reduce((sum, f) => sum + f.count, 0);
    expect(devices).toBeGreaterThan(meta.pagination?.total ?? 0);
    expect(data.facets.types.length).toBeGreaterThan(10);
    // Every product-page reviews section is rendered by a detected reviews app.
    const product = data.items.filter((s) => s.page_type === 'product');
    expect(product.every((s) => s.app?.category?.slug === 'reviews')).toBe(true);
  });

  it('filters by the industry of the store, and names it on the card', async () => {
    const all = (await api.listSections({ type: 'hero', limit: 1 })).data.facets.categories!;
    for (const { value, label, count } of all.slice(0, 3)) {
      const { data, meta } = await api.listSections({ type: 'hero', category: value, limit: 60 });
      expect(meta.pagination?.total, value).toBe(count);
      expect(data.items.every((s) => s.category?.name === label)).toBe(true);
      // Its own facet still offers the other industries.
      expect(data.facets.categories!.length).toBe(all.length);
    }
    const none = await api.listSections({ type: 'hero', category: 'no-such-thing', limit: 5 });
    expect(none.data.items).toEqual([]);
  });

  it('sums type facets to the total when unfiltered', async () => {
    const { data, meta } = await api.listSections({ limit: 1 });
    const sum = data.facets.types.reduce((s, f) => s + f.count, 0);
    // One crop per store and type, in the list and in the counts.
    expect(sum).toBe(meta.pagination?.total);
    expect(sum).toBeGreaterThan(0);
    expect(sum).toBeLessThan(SECTION_TOTAL);
  });

  it('counts a filter as the number of sections it leads to', async () => {
    const { data } = await api.listSections({ type: 'hero', sort: 'mixed', limit: 1 });
    const total = async (filter: Parameters<typeof api.listSections>[0]) =>
      (await api.listSections({ type: 'hero', limit: 1, facets: false, ...filter })).meta.pagination
        ?.total;
    for (const { value, count } of data.facets.themes.slice(0, 3))
      expect(await total({ theme: value }), value).toBe(count);
    for (const { value, count } of data.facets.devices)
      expect(await total({ device: value as 'desktop', one_per_store: true }), value).toBe(count);
    const { data: types } = await api.listSectionTypes({ examples: 1 });
    for (const t of types.items.slice(0, 5))
      expect(
        (await api.listSections({ type: t.slug, limit: 1, facets: false })).meta.pagination?.total,
        t.slug,
      ).toBe(t.stores);
  });

  it('opens the mixed order with whole pictures, slivers last', async () => {
    const first = await api.listSections({ sort: 'mixed', limit: 24, facets: false });
    const flat = first.data.items.filter((s) => s.crop.width / s.crop.height > 4.2);
    expect(flat).toEqual([]);
    expect(first.data.items.every((s) => s.crop.height >= 200)).toBe(true);
  });

  it('combines device, theme, app and store filters', async () => {
    const mobile = await api.listSections({ device: 'mobile', page_type: 'product', limit: 60 });
    expect(mobile.data.items.every((s) => s.device === 'mobile' && s.page_type === 'product')).toBe(
      true,
    );
    const prestige = await api.listSections({ theme: 'prestige', limit: 60 });
    expect(prestige.data.items.every((s) => s.theme?.slug === 'prestige')).toBe(true);
    const loox = await api.listSections({ app: 'loox', limit: 60 });
    expect(loox.data.items.length).toBeGreaterThan(0);
    expect(loox.data.items.every((s) => s.app?.slug === 'loox')).toBe(true);
    const store = await api.listSections({ store: 'youngla.com', group: 'navigation', limit: 60 });
    expect(
      store.data.items.every(
        (s) => s.store.domain === 'youngla.com' && s.type.group.slug === 'navigation',
      ),
    ).toBe(true);
    const unknown = await api.listSections({ theme: 'no-such-theme' });
    expect(unknown.meta.pagination?.total).toBe(0);
  });

  it('paginates with a cursor', async () => {
    const a = await api.listSections({ type: 'footer', limit: 10 });
    const b = await api.listSections({
      type: 'footer',
      limit: 10,
      cursor: a.meta.pagination?.next_cursor ?? '',
    });
    const ids = new Set([...a.data.items, ...b.data.items].map((s) => s.id));
    expect(ids.size).toBe(20);
    await expect(api.listSections({ cursor: 'garbage' })).rejects.toMatchObject({ status: 400 });
  });

  it('describes crops and screenshots with sizes for layout', async () => {
    const { data } = await api.listSections({ type: 'buy-box', device: 'desktop', limit: 1 });
    const card = data.items[0];
    expect(card?.rect.w).toBeLessThan(1440);
    expect(card?.crop).toMatchObject({
      width: card?.rect.w,
      height: card?.rect.h,
      is_placeholder: true,
    });
    expect(card?.hints?.column).toBe('right');
    expect(card?.screenshot.image.src).toBe(`/media/placeholder/shot/${card?.screenshot.id}.svg`);
  });

  it('lists section types with counts and previews', async () => {
    const { data } = await api.listSectionTypes();
    // Only types with captured sections are listed (cart-only types have none).
    expect(data.items.length).toBeGreaterThan(20);
    expect(data.items.every((t) => t.count > 0)).toBe(true);
    expect(data.items.map((t) => t.slug)).not.toContain('cart-summary');
    expect(data.items.find((t) => t.slug === 'header')?.count).toBe(PLACEHOLDER_SHOTS);
    expect(data.groups.reduce((s, g) => s + g.count, 0)).toBe(SECTION_TOTAL);
    expect(data.items.find((t) => t.slug === 'hero')?.preview?.type.slug).toBe('hero');
  });

  it('returns section and screenshot detail', async () => {
    const list = await api.listSections({ type: 'reviews', page_type: 'product', limit: 1 });
    const id = list.data.items[0]?.id ?? 0;
    const { data } = await api.getSection({ id });
    expect(data.section.id).toBe(id);
    expect(data.screenshot.sections.map((s) => s.id)).toContain(id);
    expect(
      data.more_like_this.every(
        (s) => s.type.slug === 'reviews' && s.store.domain !== data.section.store.domain,
      ),
    ).toBe(true);
    const shot = await api.getScreenshot({ id: data.screenshot.id });
    expect(shot.data.height).toBe(Math.max(...shot.data.sections.map((s) => s.rect.y + s.rect.h)));
    await expect(api.getScreenshot({ id: 999999 })).rejects.toMatchObject({ status: 404 });
  });
});

describe('teardowns', () => {
  it('lists and resolves notes to sections', async () => {
    const list = await api.listTeardowns();
    // One listing per file in data/curation/teardowns.
    const files = readdirSync(join(ROOT, 'data/curation/teardowns'))
      .filter((f) => f.endsWith('.md'))
      .map((f) => f.replace(/\.md$/, ''))
      .sort();
    expect(list.data.items.map((t) => t.slug).sort()).toEqual(files);
    expect(files).toContain('fishwife');
    // All of them are written from real scans and captures; none is a format demo any more.
    expect(list.data.items.filter((t) => t.is_sample)).toEqual([]);
    expect(list.data.items.find((t) => t.slug === 'youngla')).toMatchObject({
      is_sample: false,
      note_count: 5,
    });
    const { data } = await api.getTeardown({ slug: 'youngla' });
    expect(data.store.store.domain).toBe('youngla.com');
    expect(data.notes.map((n) => n.n)).toEqual([1, 2, 3, 4, 5]);
    // Placeholder plans only guess sections; a resolved note always matches its type.
    for (const note of data.notes) {
      if (note.section) expect(note.section.type.slug).toBe(note.section_type.slug);
    }
    // A note about a part an app draws carries that app.
    const drawn = await api.getTeardown({ slug: 'saltandstone' });
    expect(drawn.data.notes.some((n) => n.section?.app)).toBe(true);
  });
});
