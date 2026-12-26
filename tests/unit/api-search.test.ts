import { afterAll, describe, expect, it } from 'vitest';
import { INDUSTRY_WORDS, matchIndustries, readPair } from '../../src/lib/search-words.ts';
import { asDomain, guessDomain, matchTools } from '../../src/components/search/tools.ts';
import { tidySubtitle } from '../../src/server/repo/search.ts';
import type { Db, SqlValue } from '../../src/server/db/types.ts';
import { setup } from './helpers/db.ts';

const { db, api } = setup();
afterAll(() => db.close());

const titles = (out: Awaited<ReturnType<typeof api.search>>, kind: string) =>
  out.data.groups.find((g) => g.kind === kind)?.items.map((i) => i.title) ?? [];

describe('search', () => {
  it('prefix-matches across kinds', async () => {
    const out = await api.search({ q: 'pre' });
    expect(titles(out, 'theme')[0]).toBe('Prestige');
    expect(out.data.is_suggestion).toBe(false);
    const hit = out.data.groups.find((g) => g.kind === 'theme')?.items[0];
    expect(hit?.href).toBe('/themes/prestige');
    expect(hit?.thumbnail?.src).toMatch(/^\/media\/placeholder\/shot\/\d+\.svg$/);
  });

  it('finds apps by brand prefix with icons, and stores by domain', async () => {
    const klav = await api.search({ q: 'klav' });
    const app = klav.data.groups.find((g) => g.kind === 'app')?.items[0];
    expect(app?.ref).toBe('klaviyo');
    expect(app?.icon_url).toMatch(/^(https:\/\/|\/media\/icons\/apps\/)/);
    const store = await api.search({ q: 'youngla', kinds: ['store'] });
    expect(store.data.groups.map((g) => g.kind)).toEqual(['store']);
    expect(store.data.groups[0]?.items[0]?.href).toBe('/stores/youngla.com');
  });

  it('matches multi-word queries on every word', async () => {
    const out = await api.search({ q: 'judge rev' });
    expect(out.data.groups.find((g) => g.kind === 'app')?.items[0]?.ref).toBe('judgeme');
  });

  it('forgives a one or two letter typo when nothing matches', async () => {
    const out = await api.search({ q: 'klavyo' });
    expect(out.data.groups.find((g) => g.kind === 'app')?.items[0]?.ref).toBe('klaviyo');
    expect((await api.search({ q: 'zzzqx' })).data.groups).toEqual([]);
  });

  it('returns suggestions for an empty query and nothing for punctuation', async () => {
    const empty = await api.search({});
    expect(empty.data.is_suggestion).toBe(true);
    expect(titles(empty, 'theme')[0]).toBe('Dawn');
    expect(titles(empty, 'app')[0]).toContain('Klaviyo');
    expect(
      empty.data.groups.find((g) => g.kind === 'store')?.items.every((i) => i.ref.length > 0),
    ).toBe(true);
    const junk = await api.search({ q: '"*)(' });
    expect(junk.data.groups).toEqual([]);
  });

  it('finds a store from a pasted address', async () => {
    for (const q of ['youngla.com', 'www.youngla.com', 'https://www.youngla.com/products/x?y=1']) {
      const out = await api.search({ q });
      expect(out.data.groups.find((g) => g.kind === 'store')?.items[0]?.ref, q).toBe('youngla.com');
    }
  });

  it('knows the other words people use for a section', async () => {
    const first = async (q: string) =>
      (await api.search({ q, kinds: ['section-type'] })).data.groups[0]?.items.map((i) => i.ref);
    expect(await first('menu')).toContain('header');
    expect(await first('add to cart')).toContain('buy-box');
    expect(await first('instagram')).toContain('ugc-gallery');
  });

  it('finds a section type among other words, or written as one word', async () => {
    const top = async (q: string) => {
      const [group] = (await api.search({ q })).data.groups;
      return `${group?.kind}:${group?.items[0]?.ref}`;
    };
    expect(await top('hero section examples')).toBe('section-type:hero');
    expect(await top('buybox')).toBe('section-type:buy-box');
    expect(await top('footer design ideas')).toBe('section-type:footer');
    expect(await top('instagram feed section')).toBe('section-type:ugc-gallery');
    // An app with the word "section" in its name is still found by that name.
    expect((await api.search({ q: 'klaviyo' })).data.groups[0]?.kind).toBe('app');
  });

  it('guesses the address of a store we do not know', () => {
    expect(guessDomain('Gymshark')).toBe('gymshark.com');
    expect(guessDomain('fashion nova theme')).toBe('fashionnova.com');
    expect(guessDomain('a whole question about something')).toBeNull();
    expect(guessDomain('"<b>')).toBeNull();
  });

  it('writes subtitles as plain phrases, from a new or an old index', async () => {
    const rows = await db.all<{ subtitle: string }>(
      "SELECT subtitle FROM search_index WHERE subtitle LIKE '% · %' LIMIT 5",
    );
    expect(rows).toEqual([]);
    const out = await api.search({ q: 'klav', kinds: ['app'] });
    expect(out.data.groups[0]?.items[0]?.subtitle).toBe('Email and SMS app by Klaviyo');
    expect(tidySubtitle('app', 'Klaviyo · Email & SMS')).toBe('Email & SMS app by Klaviyo');
    expect(tidySubtitle('store', 'Prestige theme · 18 apps')).toBe('Prestige theme, 18 apps');
    expect(tidySubtitle('theme', 'by RoarTheme · $400')).toBe('by RoarTheme, $400');
    expect(tidySubtitle('teardown', 'Teardown · YoungLA')).toBe('Teardown of YoungLA');
    expect(tidySubtitle('vendor', 'Theme vendor · 3 themes')).toBe('3 themes');
  });
});

describe('industries', () => {
  const first = async (q: string) => (await api.search({ q })).data.groups[0];

  it('lead for the words people use, American and British', async () => {
    const asked: Record<string, string[]> = {
      jewelry: ['jewelry', 'jewellery', 'jewelry stores', 'best shopify jewellery stores'],
      apparel: ['clothing', 'clothes', 'fashion', 'dresses', 't-shirts'],
      footwear: ['shoes', 'sneakers', 'trainers', 'boots'],
      beauty: ['makeup', 'make up', 'skincare', 'skin care', 'cosmetics'],
      'home-and-garden': ['furniture', 'homeware', 'bedding'],
      'food-and-drink': ['coffee', 'food', 'tea'],
      'kids-and-baby': ['baby', 'kids'],
      pets: ['dog', 'cats', 'pet', 'dog food'],
    };
    for (const [slug, queries] of Object.entries(asked)) {
      for (const q of queries) {
        const group = await first(q);
        expect(group?.kind, q).toBe('industry');
        expect(group?.items[0]?.ref, q).toBe(slug);
        expect(group?.items[0]?.href, q).toBe(`/stores/category/${slug}`);
        expect(group?.items[0]?.subtitle, q).toMatch(/^\d+ stores? and what they run/);
      }
    }
  });

  it('bring their stores along, also when no store has the word in its name', async () => {
    const jewelers = titles(await api.search({ q: 'jewelry', limit: 20 }), 'store');
    const { n } = (await db.first<{ n: number }>(
      "SELECT COUNT(*) AS n FROM stores WHERE status = 'active' AND category_slug = 'jewelry'",
    ))!;
    expect(jewelers).toHaveLength(Math.min(20, n));
    expect(titles(await api.search({ q: 'jewellery', limit: 20 }), 'store')).toEqual(jewelers);
    for (const q of ['clothing', 'shoes', 'skin care', 'clothing stores'])
      expect(titles(await api.search({ q, limit: 5 }), 'store').length, q).toBeGreaterThan(3);
    const named = await api.search({ q: 'coffee', limit: 20 });
    expect(titles(named, 'store').some((t) => /coffee/i.test(t))).toBe(true);
  });

  it('use the names in the database', async () => {
    const rows = await db.all<{ slug: string; name: string }>(
      'SELECT slug, name FROM store_categories ORDER BY slug',
    );
    expect(INDUSTRY_WORDS.map(({ slug, name }) => ({ slug, name }))).toEqual(rows);
  });

  it('stay out of the way of names and unfinished words', async () => {
    expect(matchIndustries('gold rush')).toEqual([]);
    expect(matchIndustries('klaviyo')).toEqual([]);
    expect(matchIndustries('the best store')).toEqual([]);
    expect(matchIndustries('jewel')).toEqual([{ slug: 'jewelry', name: 'Jewelry', exact: false }]);
    expect((await first('sho'))?.kind).not.toBe('industry');
    const only = await api.search({ q: 'shoes', kinds: ['store'] });
    expect(only.data.groups.map((g) => g.kind)).toEqual(['store']);
  });
});

describe('two names in one query', () => {
  const lead = async (q: string) => (await api.search({ q })).data.groups[0];

  it('lead to their comparison, with both listed below', async () => {
    const pages = {
      'judge.me vs loox': '/compare/judgeme-vs-loox',
      'judge.me or loox': '/compare/judgeme-vs-loox',
      'loox versus judge.me': '/compare/judgeme-vs-loox',
      'compare klaviyo and omnisend': '/compare/klaviyo-vs-omnisend',
      'klaviyo omnisend': '/compare/klaviyo-vs-omnisend',
      'klaviyo vs omni': '/compare/klaviyo-vs-omnisend',
      'dawn vs prestige': '/compare/dawn-vs-prestige',
    };
    for (const [q, href] of Object.entries(pages)) {
      const group = await lead(q);
      expect(group?.kind, q).toBe('comparison');
      expect(group?.items, q).toHaveLength(1);
      expect(group?.items[0]?.href, q).toBe(href);
      expect(
        (await db.all('SELECT 1 FROM comparisons WHERE slug = ?', [group!.items[0]!.ref])).length,
        q,
      ).toBe(1);
    }
    const out = await api.search({ q: 'judge.me vs loox' });
    const apps = out.data.groups.find((g) => g.kind === 'app')!.items.map((i) => i.ref);
    expect(apps.slice(0, 2)).toEqual(['judgeme', 'loox']);
  });

  it('open the picker with both filled in when there is no page', async () => {
    const group = await lead('gorgias vs loox');
    expect(group?.items[0]).toMatchObject({
      kind: 'comparison',
      title: 'Gorgias vs Loox',
      href: '/compare?a=helpdesk&b=loox',
    });
  });

  it('offer what there is while the second name is still missing', async () => {
    for (const q of ['klaviyo vs', 'klaviyo vs o']) {
      const group = await lead(q);
      expect(group?.kind, q).toBe('comparison');
      expect(
        group?.items.every((i) => i.ref.includes('klaviyo')),
        q,
      ).toBe(true);
    }
  });

  it('do not see a pair in ordinary phrases', async () => {
    for (const q of [
      'candy rack',
      'klaviyo reviews',
      'judge rev',
      'google reviews',
      'cart and checkout',
      'size chart',
      'klaviyo',
    ])
      expect(
        (await api.search({ q })).data.groups.map((g) => g.kind),
        q,
      ).not.toContain('comparison');
    expect(readPair('klaviyo')).toBeNull();
    expect(readPair('a vs b vs c')).toBeNull();
  });
});

describe('guides, tools and addresses', () => {
  it('finds a guide by what it answers', async () => {
    const guide = async (q: string) =>
      (await api.search({ q })).data.groups.find((g) => g.kind === 'guide')?.items[0]?.href;
    expect(await guide('what theme')).toBe('/guides/how-to-tell-what-theme-a-store-uses');
    expect(await guide('best theme')).toBe('/guides/most-used-shopify-themes');
    expect(await guide('product page examples')).toBe('/guides/shopify-product-page-examples');
    expect(await guide('klaviyo')).toBeUndefined();
  });

  it('knows which tool a question is for', () => {
    const tool = (q: string) => matchTools(q).map((t) => t.href);
    for (const q of ['what theme', 'theme detector', 'what theme is this store using'])
      expect(tool(q), q).toEqual(['/theme-detector']);
    for (const q of ['best theme', 'theme finder', 'free themes'])
      expect(tool(q), q).toEqual(['/theme-finder']);
    expect(tool('which theme')).toEqual(['/theme-detector', '/theme-finder']);
    expect(tool('klaviyo alternatives')).toEqual(['/alternatives']);
    expect(tool('shoes')).toEqual([]);
  });

  it('tells an address from a name', () => {
    expect(asDomain('https://www.example.com/products/x')).toBe('example.com');
    expect(asDomain('jewelry')).toBeNull();
  });
});

describe('statements per search', () => {
  it('stays far below the limit of a page', async () => {
    let n = 0;
    const counted: Db = {
      ...db,
      all: <Row>(sql: string, params?: readonly SqlValue[]) => {
        n += 1;
        return db.all<Row>(sql, params);
      },
    };
    const { api: one } = setup({ db: counted });
    await one.search({ q: 'warm up' });
    for (const q of ['', 're', 'best clothing stores', 'judge.me vs loox', 'klavyo', 'skin care']) {
      n = 0;
      await one.search({ q, limit: 20 });
      expect(n, q).toBeLessThanOrEqual(11);
    }
  });
});

describe('order of the groups', () => {
  const kinds = async (q: string) => (await api.search({ q })).data.groups.map((g) => g.kind);
  it('puts the best answer first', async () => {
    expect((await kinds('dawn'))[0]).toBe('theme');
    expect((await kinds('klaviyo'))[0]).toBe('app');
    expect((await kinds('best reviews app')).slice(0, 2)).toEqual(['app-category', 'app']);
    expect((await kinds('jewelry')).slice(0, 2)).toEqual(['industry', 'store']);
  });
});
