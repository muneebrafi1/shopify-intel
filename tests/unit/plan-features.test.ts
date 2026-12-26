import { afterAll, describe, expect, it } from 'vitest';
import { listingFeatures, planFeatures } from '../../src/lib/listing.ts';
import { setup } from './helpers/db.ts';

const { db, api } = setup();
afterAll(() => db.close());

const paid = { price_cents: 29999, trial_days: 14 };
const free = { price_cents: 0, trial_days: null };
const CHARGES =
  'All charges are billed in USD. Recurring and usage-based charges are billed every 30 days.';

describe('plan features', () => {
  it('stops where the listing page goes on', () => {
    // Loox, Unlimited
    expect(
      planFeatures(
        [
          'Unlimited access to all features',
          'Priority support',
          '14-day free trial',
          CHARGES,
          'See all pricing options',
          'Reviews',
          '(10,116)',
          'Overall rating',
        ],
        paid,
      ),
    ).toEqual(['Unlimited access to all features', 'Priority support']);
    // Wishlist King: half a usage table follows.
    expect(
      planFeatures(
        ['Unlimited wishlists', 'See usage prices', 'Monthly usage tier', 'Cost per unit'],
        paid,
      ),
    ).toEqual(['Unlimited wishlists']);
    // A plan that really is about reviews keeps the word.
    expect(planFeatures(['Reviews', 'Q&A Widget', '<div'], paid)).toEqual([
      'Reviews',
      'Q&A Widget',
    ]);
  });

  it('drops what the page shows beside the plan: its trial and its price', () => {
    expect(planFeatures(['14 Day Trial', '7-day free trial, no credit card'], paid)).toEqual([
      '7-day free trial, no credit card',
    ]);
    expect(planFeatures(['14-day free trial'], { ...paid, trial_days: null })).toHaveLength(1);
    expect(planFeatures(['FREE forever', 'Up to 50 orders'], free)).toEqual(['Up to 50 orders']);
    // Loop Returns
    expect(
      planFeatures(['Starting at $340 / month', '$14/mo for stores <100 monthly orders'], {
        price_cents: 34000,
        trial_days: null,
      }),
    ).toEqual(['$14/mo for stores <100 monthly orders']);
  });

  it('takes bullets, ornaments and leftovers off a line', () => {
    const clean = (line: string) => planFeatures([line], paid)[0] ?? null;
    for (const [line, want] of [
      ['- Dedicated case manager', 'Dedicated case manager'],
      ['•\tUp to 1,000 SKUs', 'Up to 1,000 SKUs'],
      ['* Free for Development Stores', 'Free for Development Stores'],
      ['*Upto $500 in subscriptions per month*', 'Upto $500 in subscriptions per month'],
      ['+ All Lite plan features', 'All Lite plan features'],
      ['Everything in Growth, plus:', 'Everything in Growth'],
      ['Everything in Plus:', 'Everything in Plus'],
      ['All features in Free Plan and:', 'All features in Free Plan'],
      ['Everything in Growth Plan +', 'Everything in Growth Plan'],
      ['PRO+', 'Everything in PRO'],
      ['Build plus:', 'Everything in Build'],
      ['* Not compatible with Shopify Plus', 'Not compatible with Shopify Plus'],
      ['Analytics\u200b', 'Analytics'],
      ['Startup 🇪🇺 GDPR & AI-Act ✓', 'Startup GDPR & AI-Act'],
      ['+1 integration (e.g. Klaviyo)', '+1 integration (e.g. Klaviyo)'],
      ['∞ Visitors', '∞ Visitors'],
    ] as const)
      expect(clean(line), line).toBe(want);
    for (const line of [
      '(17)',
      '4.9',
      '------------------------------',
      '&more',
      '+ more',
      'Plus:',
      'More at link below ↓',
      'Click "See all pricing options" for info',
      '[3 APPS IN ONE PLACE FOR FREE]',
      '★ Hunt for BFCM surprises in-app ★',
      'Built for Shopify',
    ])
      expect(clean(line), line).toBeNull();
  });

  it('says each thing once', () => {
    expect(planFeatures(['Live chat', '- Live Chat', 'Email'], paid)).toEqual([
      'Live chat',
      'Email',
    ]);
  });

  it('leaves a seasonal word in a listing that names a real feature', () => {
    expect(listingFeatures(['[NEW] Volume bundles', 'Flash sales, BFCM sales, free gift'])).toEqual(
      ['Volume bundles', 'Flash sales, BFCM sales, free gift'],
    );
  });

  it('leaves no page text in any plan of the 100 most used apps', async () => {
    const { data } = await api.listApps({ limit: 100, sort: 'usage' });
    let lines = 0;
    for (const { slug } of data.items) {
      const { data: detail } = await api.getApp({ slug, stores_limit: 0 });
      for (const plan of detail.app.plans) {
        const where = `${slug}, ${plan.name}`;
        expect(new Set(plan.features).size, where).toBe(plan.features.length);
        for (const f of plan.features) {
          lines += 1;
          expect(f, where).not.toMatch(
            /pricing options|charges are billed|^\(?[\d,.]+\)?$|^overall rating|<div|^[-*•]|[:;,]$|\s{2}/i,
          );
          if (plan.trial_days) expect(f, where).not.toBe(`${plan.trial_days}-day free trial`);
        }
      }
    }
    expect(lines).toBeGreaterThan(500);
  }, 60_000);
});
