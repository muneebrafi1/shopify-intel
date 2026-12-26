/**
 * What teardowns say about our own numbers ("rare", "as many as", "eight apps") has to hold for
 * the stores the site counts today. When new data breaks one, rewrite the sentence.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { setup } from './helpers/db.ts';

const { db, api } = setup();
afterAll(() => db.close());

const NUMBERS = [
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
];
const users = async (app: string) => (await api.getApp({ slug: app })).data.app.usage.stores;
const both = async (a: string, b: string) => {
  const on = async (app: string) =>
    (await api.listStores({ app, limit: 60, facets: false })).data.items.map((s) => s.domain);
  const second = new Set(await on(b));
  return (await on(a)).filter((d) => second.has(d));
};

describe('teardowns', () => {
  it('say how many apps the store page shows', async () => {
    const { items } = (await api.listTeardowns()).data;
    let checked = 0;
    for (const { slug } of items) {
      const { teardown, store } = (await api.getTeardown({ slug })).data;
      const said = /\b(six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen) apps\b/i.exec(
        teardown.body_md,
      );
      if (!said) continue;
      checked += 1;
      expect(NUMBERS.indexOf(said[1]!.toLowerCase()) + 6, slug).toBe(store.apps.total);
    }
    expect(checked).toBeGreaterThan(8);
  });

  it('are dated after the pictures they describe', async () => {
    for (const t of (await api.listTeardowns()).data.items) {
      // The first captures were taken on 25 November 2026.
      expect(t.published_at! >= '2026-11-25', t.slug).toBe(true);
    }
  });

  it('call an app rare only while it is', async () => {
    for (const app of ['monk-free-gift-with-purchase', 'giftnote', 'inveterate'])
      expect(await users(app), app).toBeLessThan(10);
    expect(await users('algolia-search')).toBeLessThan(20);
    const crow = (await api.getApp({ slug: 'black-crow-ai' })).data.app.usage;
    expect(Math.round((crow.stores / crow.denominator) * 100)).toBe(2);
    expect(await both('limespot', 'nosto-personalization-for-shopify')).toEqual([
      'marinelayer.com',
    ]);
    const pair = await both('black-crow-ai', 'visually-io');
    expect(pair).toContain('saltandstone.com');
    expect(pair.length).toBeLessThan(8);
  });

  it('The Sill: Horizon is second to Dawn', async () => {
    const top = (await api.getInsights({})).data.themes.items.slice(0, 2);
    expect(top.map((t) => t.theme.slug)).toEqual(['dawn', 'horizon']);
  });
});
