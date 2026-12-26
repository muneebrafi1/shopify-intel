/**
 * Additions for the sections library pages: the "mixed" browsing order (stable, keyset
 * paginated), distinct store/theme counts per type, and a section's place within its type.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { get, setup } from './helpers/db.ts';

const { db, api, http } = setup();
afterAll(() => db.close());

describe('sections library order', () => {
  it("'mixed' is stable, paginates without gaps and interleaves stores", async () => {
    const a = await api.listSections({ sort: 'mixed', limit: 20 });
    const again = await api.listSections({ sort: 'mixed', limit: 20 });
    expect(again.data.items.map((s) => s.id)).toEqual(a.data.items.map((s) => s.id));
    const b = await api.listSections({
      sort: 'mixed',
      limit: 20,
      cursor: a.meta.pagination?.next_cursor ?? '',
    });
    const ids = [...a.data.items, ...b.data.items].map((s) => s.id);
    expect(new Set(ids).size).toBe(40);
    expect(new Set(a.data.items.map((s) => s.store.domain)).size).toBeGreaterThan(5);
    // Cursors are tied to their order.
    await expect(
      api.listSections({ sort: 'id', cursor: a.meta.pagination?.next_cursor ?? '' }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('walks every section of a type exactly once', async () => {
    const seen: number[] = [];
    let cursor: string | undefined;
    do {
      const page = await api.listSections({ type: 'reviews', sort: 'mixed', limit: 10, cursor });
      seen.push(...page.data.items.map((s) => s.id));
      cursor = page.meta.pagination?.next_cursor ?? undefined;
    } while (cursor);
    const { meta } = await api.listSections({ type: 'reviews', limit: 1 });
    expect(seen).toHaveLength(meta.pagination?.total ?? -1);
    expect(new Set(seen).size).toBe(seen.length);
  });
});

describe('section type counts', () => {
  it('reports distinct stores and themes per type', async () => {
    const { data } = await api.listSectionTypes();
    const header = data.items.find((t) => t.slug === 'header');
    expect(header?.stores).toBeGreaterThan(1);
    expect(header?.stores).toBeLessThanOrEqual(header?.count ?? 0);
    expect(header?.themes).toBeGreaterThan(0);
    expect(header?.themes).toBeLessThanOrEqual(header?.stores ?? 0);
  });
});

describe('section position in its type', () => {
  it('links prev/next in library order and counts the position', async () => {
    const ids: number[] = [];
    let cursor: string | undefined;
    do {
      const page = await api.listSections({ type: 'reviews', sort: 'mixed', limit: 60, cursor });
      ids.push(...page.data.items.map((s) => s.id));
      cursor = page.meta.pagination?.next_cursor ?? undefined;
    } while (cursor);
    const mid = ids[3]!;
    const { data } = await api.getSection({ id: mid });
    expect(data.in_type).toMatchObject({
      position: 4,
      total: ids.length,
      prev: { id: ids[2], href: `/sections/reviews/${ids[2]}` },
      next: { id: ids[4], href: `/sections/reviews/${ids[4]}` },
    });
    const first = await api.getSection({ id: ids[0]! });
    expect(first.data.in_type.prev).toBeNull();
    const last = await api.getSection({ id: ids[ids.length - 1]! });
    expect(last.data.in_type.next).toBeNull();
    expect(last.data.in_type.position).toBe(ids.length);
  });
});

describe('section type detail', () => {
  it('describes heights, places on the page and neighbours of a type', async () => {
    const { data } = await api.getSectionType({ type: 'hero' });
    expect(data.section_type.slug).toBe('hero');
    const desktop = data.devices.find((d) => d.device === 'desktop')!;
    expect(desktop.height.p25).toBeLessThanOrEqual(desktop.height.p50);
    expect(desktop.height.p50).toBeLessThanOrEqual(desktop.height.p75);
    expect(desktop.height.p25).toBeGreaterThan(0);
    expect(data.devices.reduce((n, d) => n + d.count, 0)).toBe(data.section_type.count);
    const home = data.pages.find((p) => p.page_type === 'home')!;
    expect(home.position).toBeGreaterThanOrEqual(1);
    expect(home.position).toBeLessThanOrEqual(home.of);
    expect(data.before[0]?.type.slug).toBe('header');
    expect(data.after.every((n) => n.type.slug !== 'hero')).toBe(true);
    await expect(api.getSectionType({ type: 'cart-items' })).rejects.toMatchObject({ status: 404 });
  });

  it('returns example crops only when asked, one per store', async () => {
    const plain = await api.listSectionTypes();
    expect(plain.data.items.every((t) => t.examples === undefined)).toBe(true);
    const { data } = await api.listSectionTypes({ examples: 5 });
    const hero = data.items.find((t) => t.slug === 'hero')!;
    expect(hero.examples).toHaveLength(5);
    expect(hero.examples!.every((s) => s.type.slug === 'hero')).toBe(true);
    expect(new Set(hero.examples!.map((s) => s.store.domain)).size).toBe(5);
  });
});

describe('sections by id', () => {
  it('returns just those sections, over HTTP too', async () => {
    const { data } = await api.listSections({ type: 'hero', limit: 3 });
    const ids = data.items.map((s) => s.id);
    const some = await api.listSections({ ids, limit: 60, facets: false });
    expect(some.data.items.map((s) => s.id).sort()).toEqual([...ids].sort());
    const res = await get(http, `/api/v1/sections?ids=${ids.join(',')}&facets=false`);
    const body = (await res.json()) as { data: { items: Array<{ id: number }> } };
    expect(body.data.items).toHaveLength(3);
    expect((await get(http, '/api/v1/sections?ids=abc')).status).toBe(400);
  });
});
