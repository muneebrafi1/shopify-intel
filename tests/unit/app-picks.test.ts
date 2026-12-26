import { describe, expect, it } from 'vitest';
import {
  boardPicks,
  difference,
  freePlanLine,
  newerSince,
  orderedPlans,
  pickAnswers,
  priceAnswer,
  priceShort,
} from '../../src/components/apps/picks.ts';
import { GOALS, JOBS, MAIN_JOBS, jobFor } from '../../src/components/apps/jobs.ts';
import type { AppListItem, AppPricing } from '../../src/server/api/v1/types.ts';

const price = (p: Partial<AppPricing> = {}): AppPricing => ({
  free_plan: null,
  from_cents: null,
  label: null,
  trial_days: null,
  free_to_install: false,
  ...p,
});
const app = (
  slug: string,
  p: Partial<Omit<AppListItem, 'usage' | 'pricing'>> & {
    stores?: number;
    pricing?: Partial<AppPricing>;
  } = {},
): AppListItem => {
  const { stores = 0, pricing, ...rest } = p;
  return {
    slug,
    name: slug,
    short_name: slug,
    icon_url: null,
    href: `/apps/${slug}`,
    category: null,
    developer: null,
    tagline: null,
    rating: null,
    reviews: null,
    built_for_shopify: null,
    profile: 'full',
    usage: { stores, share: 0, denominator: 100, rank: 1, source: 's', as_of: '2026-11-17' },
    category_rank: 1,
    cta: null,
    ...rest,
    pricing: price(pricing),
  };
};

describe('price wording', () => {
  it('says what it costs and what to know next', () => {
    expect(priceAnswer(price({ free_plan: true, from_cents: 1500 }))).toEqual({
      main: 'Free plan',
      sub: 'paid plans from $15 a month',
    });
    expect(priceAnswer(price({ free_plan: false, from_cents: 14900, trial_days: 60 }))).toEqual({
      main: 'From $149 a month',
      sub: '60-day free trial',
    });
    expect(priceShort(price({ free_plan: true, from_cents: 4999 }))).toBe('Free, then $49.99/mo');
    expect(priceAnswer(price())).toBeNull();
    expect(priceShort(price())).toBe('Price not listed');
  });

  it('never calls a "free to install" listing free', () => {
    const p = price({ free_plan: true, from_cents: 0, free_to_install: true });
    expect(priceAnswer(p)?.main).toBe('Free to install');
    expect(priceShort(p)).toBe('Free to install');
    // With paid plans listed, the price is the paid one.
    expect(priceShort({ ...p, from_cents: 5900 })).toBe('From $59/mo');
  });
});

describe('picks for a job', () => {
  const apps = [
    app('big', { stores: 90, rating: 4.7, reviews: 3000, pricing: { from_cents: 9900 } }),
    app('loved', {
      stores: 20,
      rating: 4.9,
      reviews: 400,
      pricing: { free_plan: true, from_cents: 2000 },
    }),
    app('three-reviews', {
      stores: 10,
      rating: 5,
      reviews: 3,
      pricing: { free_plan: true, from_cents: 100 },
    }),
    app('install-only', {
      stores: 50,
      rating: 4,
      reviews: 200,
      pricing: { free_plan: true, from_cents: 0, free_to_install: true },
    }),
  ];
  const by = Object.fromEntries(pickAnswers(apps).map((p) => [p.key, p]));

  it('ranks use, rating, free plan and price with sensible minimums', () => {
    expect(by.used?.app.slug).toBe('big');
    expect(by.used?.next?.slug).toBe('install-only');
    expect(by.rated?.app.slug).toBe('loved'); // not the 5.0 from three reviews
    expect(by.free?.app.slug).toBe('loved'); // "free to install" is not a free plan
    expect(by.free?.next).toBeNull();
    expect(by.cheapest?.app.slug).toBe('loved');
    expect(by.cheapest?.next?.slug).toBe('big');
  });

  it('takes the best rated and the free pick from apps that stores really use', () => {
    const many = [
      ...apps,
      app('perfect-but-rare', {
        stores: 6,
        rating: 5,
        reviews: 90,
        pricing: { free_plan: true, from_cents: 900 },
      }),
      app('cheap-but-disliked', {
        stores: 40,
        rating: 3.3,
        reviews: 500,
        pricing: { free_plan: true, from_cents: 500 },
      }),
    ];
    const got = Object.fromEntries(pickAnswers(many).map((p) => [p.key, p]));
    expect(got.rated?.app.slug).toBe('loved');
    expect(got.rated?.next?.slug).toBe('big'); // on 90 stores, before the 5.0 on six
    expect(got.free?.app.slug).toBe('loved');
    expect(got.cheapest?.app.slug).toBe('cheap-but-disliked');
    // Nothing rated under 4 is a pick for its rating or its free plan.
    expect(pickAnswers([many.at(-1)!]).map((p) => p.key)).toEqual(['used', 'cheapest']);
  });

  it('names a newer app only when it is recent, liked and in use', () => {
    const young = { launched_on: '2024-06-10', rating: 4.8, reviews: 300 };
    expect(newerSince(app('x', young))).toBe(2024);
    expect(newerSince(app('x', { launched_on: '2019-01-01' }))).toBeNull();
    expect(newerSince(app('x'))).toBeNull();
    const newer = (a: AppListItem) =>
      pickAnswers([...apps, a]).find((p) => p.key === 'newer')?.app.slug;
    expect(newer(app('young', { stores: 12, ...young }))).toBe('young');
    expect(newer(app('young', { stores: 2, ...young }))).toBeUndefined();
    expect(newer(app('young', { stores: 12, ...young, rating: 4.2 }))).toBeUndefined();
  });

  it('puts three different apps on the board and says why each is there', () => {
    expect(boardPicks(apps).map((b) => [b.app.slug, b.why])).toEqual([
      ['big', 'Most used'],
      ['loved', 'Free pick, rated 4.9'],
      ['install-only', 'Also used'],
    ]);
    const [only] = boardPicks([apps[1]!]);
    expect(only?.why).toBe('Most used, and the free pick');
    expect(boardPicks([app('unknown')])).toEqual([]);
  });

  it('leaves out questions the data cannot answer', () => {
    expect(pickAnswers([app('unknown')])).toEqual([]);
    expect(pickAnswers([app('a', { stores: 3 })]).map((p) => p.key)).toEqual(['used']);
  });
});

describe('one line of difference', () => {
  const judge = app('judge', {
    stores: 315,
    rating: 5,
    reviews: 50000,
    pricing: { free_plan: true, from_cents: 1500 },
  });
  it('leads with price, then rating or use', () => {
    expect(
      difference(
        judge,
        app('loox', {
          stores: 67,
          rating: 4.9,
          reviews: 10000,
          pricing: { free_plan: true, from_cents: 4999 },
        }),
      ),
    ).toBe('Paid plans start higher, at $49.99 a month.');
    expect(
      difference(
        judge,
        app('plus', { stores: 10, rating: 3.8, reviews: 40, pricing: { from_cents: 14900 } }),
      ),
    ).toBe('No free plan: starts at $149 a month. Rated lower, 3.8 against 5.0.');
    const near = { rating: 4.9, reviews: 90, pricing: { free_plan: true, from_cents: 1500 } };
    expect(difference(app('small', { stores: 4, ...near }), judge)).toBe(
      'Starts at the same price, $15 a month. On more of the stores we checked, 315 against 4.',
    );
  });
  it('states the price and rating of the other app when this one has none on record', () => {
    expect(difference(app('rebuy', { stores: 145 }), judge)).toBe(
      'Shows its price: free, then $15/mo. Rated 5.0 from 50,000 App Store reviews.',
    );
  });
  it('says when the other listing hides its prices', () => {
    const big = app('big', {
      stores: 77,
      rating: 3.8,
      reviews: 15,
      pricing: { free_plan: true, from_cents: 0, free_to_install: true },
    });
    expect(difference(judge, big)).toBe('Free to install, with no other price listed.');
  });
  it('falls back to use, then to the tagline', () => {
    expect(difference(judge, app('x', { stores: 9 }))).toBe(
      'On 9 of the stores we checked, against 315.',
    );
    expect(difference(judge, app('y', { tagline: 'Collect reviews' }))).toBe('Collect reviews');
  });
});

describe('plans', () => {
  it('orders by price and drops stray markup and billing small print', () => {
    const plan = (name: string, price_cents: number | null, features: string[] = []) => ({
      name,
      price_label: '',
      price_cents,
      period: 'month',
      trial_days: null,
      features,
    });
    expect(
      orderedPlans([plan('Pro', 9900), plan('Ask', null), plan('Free', 0)]).map((p) => p.name),
    ).toEqual(['Free', 'Pro', 'Ask']);
  });
});

describe('what a free plan includes', () => {
  it('shows the cap when there is one', () => {
    expect(freePlanLine(['Set up in admin', 'Up to 250 active profiles', 'Dashboards'])).toBe(
      'Up to 250 active profiles',
    );
    expect(freePlanLine(['17+ widgets', 'Up to 500 orders'])).toBe('Up to 500 orders');
    expect(freePlanLine(['Quizzes', '100 responses / mo'])).toBe('100 responses / mo');
  });
  it('then what is unlimited, then the first line, in sentence case', () => {
    expect(freePlanLine(['Banner', 'UNLIMITED BANNER IMPRESSIONS'])).toBe(
      'Unlimited banner impressions',
    );
    expect(freePlanLine(['Returns portal', 'Tracking'])).toBe('Returns portal');
    expect(freePlanLine([])).toBeNull();
  });
});

describe('job copy', () => {
  it('has a goal, a description and three to five checks for every written job', () => {
    const grouped = GOALS.flatMap((g) => g.jobs);
    for (const [slug, job] of Object.entries(JOBS)) {
      expect(grouped, slug).toContain(slug);
      expect(job.does, slug).toMatch(/^They .+\.$/);
      expect(job.checks.length, slug).toBeGreaterThanOrEqual(3);
      expect(job.checks.length, slug).toBeLessThanOrEqual(5);
    }
    expect(new Set(grouped).size).toBe(grouped.length);
    for (const slug of MAIN_JOBS) expect(JOBS[slug], slug).toBeDefined();
  });

  it('names a small category without written copy', () => {
    expect(jobFor({ slug: 'store-locator', name: 'Store locator' }).plural).toBe(
      'store locator apps',
    );
  });
});
