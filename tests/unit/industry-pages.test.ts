/**
 * The logic of /themes/for/<industry>, /apps/for/<industry> and /apps/<app>/stores against the seed:
 * every sentence follows from the counts, and every checklist names features themes really list.
 */
import { afterAll, describe, expect, it } from 'vitest';
import {
  appQuestions,
  appsAnswer,
  board,
  middleHalf,
  usualCost,
} from '../../src/components/industry/apps.ts';
import { galleryLead, galleryQuestions } from '../../src/components/industry/gallery.ts';
import {
  appStoresInput,
  tradeAppsInput,
  tradeThemesInput,
} from '../../src/components/industry/inputs.ts';
import {
  checklist,
  standing,
  tradeAnswer,
  tradePicks,
  tradeQuestions,
  tradeThemes,
  type TradeTheme,
} from '../../src/components/industry/themes.ts';
import { FEATURES, NEEDS } from '../../src/components/industry/trades.ts';
import { tradeStores } from '../../src/components/industry/words.ts';
import { setup } from './helpers/db.ts';

const { db, api } = setup();
afterAll(() => db.close());

const industries = async () => (await api.getInsights({})).data.industries;
const broken = /undefined|NaN|null|\[object|\s{2,}|\.\./;

/** A theme with only the facts the copy reads. */
const row = (
  name: string,
  stores: number,
  cents: number,
  { usual = stores / 60, has = 0 }: { usual?: number; has?: number } = {},
): TradeTheme =>
  ({
    theme: {
      slug: name.toLowerCase(),
      name,
      href: `/themes/${name.toLowerCase()}`,
      price: { cents, label: cents ? `$${cents / 100}` : 'Free', is_free: cents === 0 },
      reviews: null,
      evidence: { of: 60, features: ['Quick view'] },
    },
    stores,
    share: stores / 60,
    usual,
    has: NEEDS['jewelry']!.slice(0, has),
    lacks: NEEDS['jewelry']!.slice(has),
  }) as unknown as TradeTheme;

describe('themes for an industry', () => {
  it('has a checklist for every industry, made of features some theme lists', async () => {
    const listed = new Set(
      (await api.listThemes({ evidence: true, limit: 100, facets: false })).data.items.flatMap(
        (t) => t.evidence!.features,
      ),
    );
    for (const item of Object.keys(FEATURES)) expect(listed, item).toContain(item);
    for (const { slug } of await industries())
      expect(NEEDS[slug]?.length, slug).toBeGreaterThanOrEqual(6);
  });

  it('counts the same stores as the rest of the site, in every industry', async () => {
    for (const industry of await industries()) {
      const { data } = await api.getInsights({ category: industry.slug });
      const themes = await api.listThemes(tradeThemesInput(industry.slug));
      const rows = tradeThemes(themes.data.items, industry.slug);
      const stores = tradeStores(industry);
      expect(rows.reduce((n, r) => n + r.stores, 0)).toBe(data.themes.identified);

      const picks = tradePicks(rows, stores);
      expect(new Set(picks.map((p) => p.item)).size).toBe(picks.length);
      expect(picks[0]!.item).toBe(rows[0]);
      const check = checklist(rows, industry.slug);
      expect(check.rows.length + check.shared.length).toBe(NEEDS[industry.slug]!.length);
      const text = [
        tradeAnswer(rows, data.sample.stores, stores),
        ...picks.flatMap((p) => [p.role, ...p.reasons]),
        ...tradeQuestions({ rows, check, kinds: null, industry, of: 10, pairs: [] }).flatMap(
          (q) => [q.q, q.a],
        ),
      ];
      for (const t of text) expect(t).not.toMatch(broken);
    }
  });

  it('says how clear the lead is', () => {
    const answer = (...rows: TradeTheme[]) => tradeAnswer(rows, 60, 'jewelry stores');
    expect(answer(row('Dawn', 9, 0, { usual: 0.05 }), row('Impact', 3, 40000))).toMatch(
      /^Dawn is the clear favorite: 9 of the 60 .+ Dawn is free\. The paid theme they use most is Impact, \$400, on 3\.$/,
    );
    expect(answer(row('Dawn', 5, 0), row('Impact', 4, 40000))).toMatch(
      /^Dawn is just ahead, on 5 of .+ Impact follows with 4\./,
    );
    expect(answer(row('Dawn', 4, 0), row('Impact', 4, 40000))).toMatch(
      /^Dawn and Impact are level at the top.+ Dawn is free, Impact costs \$400\.$/,
    );
    expect(answer(row('Dawn', 2, 0))).toMatch(/^No theme stands out/);
    expect(answer()).toMatch(/^None of the 60 jewelry stores/);
  });

  it('gives the third pick only to a theme with more of the checklist, or a favorite', () => {
    const keys = (...rows: TradeTheme[]) => tradePicks(rows, 'jewelry stores').map((p) => p.key);
    const [dawn, impact] = [row('Dawn', 9, 0), row('Impact', 5, 40000, { has: 4 })];
    expect(keys(dawn, impact, row('Concept', 1, 40000, { has: 7 }))).toEqual([
      'most',
      'paid',
      'fit',
    ]);
    expect(keys(dawn, impact, row('Flow', 3, 32000, { usual: 0.01 }))).toEqual([
      'most',
      'paid',
      'lean',
    ]);
    expect(keys(dawn, impact, row('Flow', 1, 32000))).toEqual(['most', 'paid']);
  });

  it('accounts for every store of an industry', async () => {
    const { data } = await api.listIndustryStacks({});
    for (const s of data.industries) {
      const { parts, title, text } = standing(s.themes, s.stores, 'pet stores', []);
      expect(parts.reduce((n, p) => n + p.value, 0)).toBe(s.stores);
      expect(`${title} ${text}`).not.toMatch(broken);
    }
  });
});

describe('apps for an industry', () => {
  it('builds the board, the cost and the answers from the same counts', async () => {
    for (const industry of await industries()) {
      const { data } = await api.getInsights({ category: industry.slug });
      const { data: listed } = await api.listApps(tradeAppsInput(data.jobs));
      const facts = new Map(listed.items.map((a) => [a.slug, a]));
      const { rows, rest } = board(data, []);
      expect(rows.length).toBeGreaterThanOrEqual(5);
      expect(rest.some((j) => rows.some((r) => r.job === j))).toBe(false);

      const cost = usualCost(data, facts);
      expect(cost.rows.length).toBeGreaterThanOrEqual(4);
      expect(cost.cents).toBe(cost.rows.reduce((n, r) => n + (r.cents ?? 0), 0));
      for (const r of cost.rows) {
        // The price is the listing's own, and a "free plan" is one a live store can stay on.
        const pricing = facts.get(r.app.app.slug)!.pricing;
        expect(r.cents ?? 0).toBe(pricing.from_cents ?? 0);
        if (r.free) expect(facts.get(r.free.app.slug)!.pricing.free_to_install).not.toBe(true);
      }
      const text = [
        appsAnswer(data, tradeStores(industry)),
        ...appQuestions({ data, facts, cost, spread: [3, 9], pairs: [] }).flatMap((q) => [
          q.q,
          q.a,
        ]),
      ];
      for (const t of text) expect(t).not.toMatch(broken);
    }
  });

  it('gives the middle half of the stores, and none for a handful', () => {
    const stores = Array.from({ length: 20 }, (_, i) => ({ app_count: i + 1 }));
    expect(middleHalf(stores)).toEqual([6, 16]);
    expect(middleHalf(stores.slice(0, 11))).toBeNull();
  });
});

describe('stores that use an app', () => {
  it('lists as many stores as it says, and answers without broken words', async () => {
    for (const slug of ['klaviyo', 'okendo-reviews', 'smart-seo']) {
      const { data: usage } = await api.getAppUsage({ slug });
      const list = await api.listStores(appStoresInput(slug));
      expect(list.meta.pagination?.total).toBe(usage.stores);
      const { data: detail } = await api.getApp({ slug });
      const text = [
        galleryLead(detail.app.short_name, usage),
        ...galleryQuestions(detail, usage, list.data.items).flatMap((q) => [q.q, q.a]),
      ];
      expect(text[0]).toContain(`${usage.stores} of the ${usage.sample}`);
      for (const t of text) expect(t).not.toMatch(broken);
    }
  });
});
