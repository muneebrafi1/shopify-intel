/**
 * Numbers in the guides are read live, but some sentences around them say what the numbers mean
 * ("the heaviest stacks", "one leader and a long tail"). Each check below is one of those
 * sentences. When new data breaks one, the sentence in the named guide has to be rewritten;
 * adjusting the check alone would leave a false statement on the site.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ofStores, openingPicture, typesInText } from '../../src/components/guides/text.ts';
import { SECTION_TYPES } from '../../src/lib/taxonomy.ts';
import type { IndustryStacks, Insights } from '../../src/server/api/v1/types.ts';
import { setup } from './helpers/db.ts';

const { db, api } = setup();
let stacks: IndustryStacks;
let insights: Insights;
beforeAll(async () => {
  stacks = (await api.listIndustryStacks()).data;
  insights = (await api.getInsights({})).data;
});
afterAll(() => db.close());

const industry = (slug: string) => stacks.industries.find((i) => i.industry?.slug === slug)!;
const share = (slug: string, job: string) =>
  industry(slug).jobs.find((j) => j.category.slug === job)!.share;
const all = (job: string) => stacks.overall.jobs.find((j) => j.category.slug === job)!;
const apps = (job: string) => insights.jobs.find((j) => j.category.slug === job)!.apps;

describe('most-used-shopify-themes', () => {
  it('"no theme dominates"', () => {
    expect(insights.themes.items[0]!.share).toBeLessThan(0.25);
  });
});

describe('most-used-shopify-apps', () => {
  it('"the one job nearly every store here has an app for", with free plans at the top', () => {
    expect(all('email-and-sms').share).toBeGreaterThan(0.8);
    expect(apps('email-and-sms')[0]!.free_plan).toBe(true);
    expect(apps('reviews')[0]!.free_plan).toBe(true);
  });
  it('"few stores run two" support apps, and form builders are in the group', () => {
    const support = all('chat-and-support');
    expect(support.several / support.stores).toBeLessThan(0.15);
    expect(apps('chat-and-support').some((a) => /form builder/i.test(a.app.short_name))).toBe(true);
  });
  it('Okendo is counted as a reviews app', () => {
    expect(apps('reviews').map((a) => a.app.slug)).toContain('okendo-reviews');
  });
  it('"returns portals lead" in shipping and returns', () => {
    const top = apps('shipping-and-returns')
      .slice(0, 2)
      .map((a) => a.app.slug);
    expect(top.sort()).toEqual(['loop-returns', 'redo']);
  });
  it('"one leader and a long tail" in upsells', () => {
    const [first, second] = apps('upsell-and-bundles');
    expect(first!.stores).toBeGreaterThan(second!.stores * 2);
  });
});

describe('shopify-app-stack-by-industry', () => {
  it('beauty and wellness have "the heaviest stacks", jewelry "the fewest apps"', () => {
    const medians = stacks.industries.map((i) => i.apps_median);
    expect(industry('health-and-wellness').apps_median).toBe(Math.max(...medians));
    expect(industry('beauty').apps_median).toBeGreaterThan(stacks.overall.apps_median);
    expect(industry('jewelry').apps_median).toBe(Math.min(...medians));
  });
  it('clothes: "subscriptions hardly exist", selling abroad and fewer review apps', () => {
    expect(share('apparel', 'subscriptions')).toBeLessThan(0.1);
    for (const slug of ['apparel', 'jewelry'])
      expect(all('reviews').share - share(slug, 'reviews')).toBeGreaterThan(0.1);
    expect(share('apparel', 'currency-and-translation')).toBeGreaterThan(
      all('currency-and-translation').share,
    );
  });
  it('food: wishlists, returns and currency apps "are all rarer than average"', () => {
    for (const job of [
      'wishlist-and-back-in-stock',
      'shipping-and-returns',
      'currency-and-translation',
    ])
      expect(share('food-and-drink', job)).toBeLessThan(all(job).share);
  });
  it('home and garden: the first jobs as often as anyone, fewer extras', () => {
    for (const job of ['reviews', 'chat-and-support'])
      expect(Math.abs(share('home-and-garden', job) - all(job).share)).toBeLessThan(0.08);
    expect(share('home-and-garden', 'upsell-and-bundles')).toBeLessThan(
      all('upsell-and-bundles').share,
    );
    expect(
      stacks.industries.find((i) => i.industry?.slug === 'home-and-garden')!.apps_median,
    ).toBeLessThan(stacks.overall.apps_median);
    expect(share('home-and-garden', 'payments-and-bnpl')).toBeGreaterThan(
      all('payments-and-bnpl').share,
    );
    expect(share('home-and-garden', 'currency-and-translation')).toBeLessThan(0.08);
  });
  it('beauty and wellness lean on repeat buying and proof', () => {
    expect(share('beauty', 'loyalty-and-rewards')).toBeGreaterThan(
      all('loyalty-and-rewards').share,
    );
    expect(share('health-and-wellness', 'subscriptions')).toBeGreaterThan(
      all('subscriptions').share * 2,
    );
    expect(share('beauty', 'reviews')).toBeGreaterThan(all('reviews').share);
  });
  it('electronics use page builders "more than in fashion"', () => {
    expect(share('electronics', 'page-builders-and-sections')).toBeGreaterThan(
      share('apparel', 'page-builders-and-sections'),
    );
  });
});

describe('wording helpers', () => {
  it('has a clean plural for every section type', () => {
    for (const t of SECTION_TYPES) {
      const text = typesInText(t);
      expect(text).not.toMatch(/ss$|undefined/);
      expect(text.length).toBeGreaterThan(2);
    }
    expect(typesInText({ slug: 'ugc-gallery', name: 'UGC' })).toBe('customer photos');
    expect(typesInText({ slug: 'faq', name: 'FAQ' })).toBe('FAQs');
  });
  it('says "no footwear stores" rather than 0%', () => {
    expect(ofStores(0, 'footwear')).toBe('no footwear stores');
    expect(ofStores(0.04, 'activewear')).toBe('4% of activewear stores');
  });
  it('only says "most stores" when it is certain', () => {
    expect(openingPicture(0.76, 0.25)).toMatch(/^Most stores/);
    expect(openingPicture(0.45, 0.4)).not.toMatch(/most stores/i);
  });
});
