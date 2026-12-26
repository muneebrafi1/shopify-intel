import { afterAll, describe, expect, it } from 'vitest';
import { listingTopics, planCounts, priceModel, topicGap } from '../../src/lib/listing.ts';
import { differences } from '../../src/components/compare/differences.ts';
import { bestFree, lookingFor, options } from '../../src/components/compare/alternatives.ts';
import { pairQuestions } from '../../src/components/compare/questions.ts';
import { quickFacts, quickVerdict } from '../../src/components/compare/quick.ts';
import {
  appReasons,
  leadsEverywhere,
  leanings,
  themeReasons,
  verdict,
  type AppFactSet,
  type ThemeFactSet,
} from '../../src/components/compare/verdict.ts';
import { plainAppName } from '../../scripts/seed/normalize.ts';
import { setup } from './helpers/db.ts';

const { db, api } = setup();
afterAll(() => db.close());

const app = (over: Partial<AppFactSet> = {}): AppFactSet => ({
  name: 'X',
  stores: 50,
  scanned: 1000,
  curated: 40,
  rating: 4.8,
  reviews: 500,
  badge: null,
  model: 'freemium',
  fromCents: 1000,
  trialDays: null,
  languages: null,
  listedUnder: null,
  jobSlug: 'reviews',
  onAppStore: true,
  onlyHere: [],
  ...over,
});
const keys = (x: AppFactSet, y: AppFactSet) => appReasons(x, y).map((r) => r.key);

describe('reasons for an app', () => {
  it('says nothing when the facts are the same', () => {
    expect(appReasons(app(), app({ name: 'Y' }))).toEqual([]);
  });

  it('tells a free plan, a trial-only plan and "free to install" apart', () => {
    const paid = app({ name: 'Y', model: 'paid', fromCents: 14900 });
    expect(appReasons(app(), paid)[0]).toMatchObject({
      key: 'price',
      want: 'a free plan to start on',
      fact: 'Y has none and starts at $149 a month; here paid plans start at $10.',
    });
    const limited = app({ name: 'Y', model: 'limited', fromCents: 900 });
    expect(appReasons(app(), limited)[0]?.fact).toContain('free only to try it out');
    // "Free to install" is no price: it never wins on price, and the other side gets no "cheaper".
    const install = app({ name: 'Y', model: 'install', fromCents: 0 });
    expect(keys(install, app())).not.toContain('price');
    expect(keys(app(), install)).toEqual(['known-price']);
  });

  it('ignores ratings with too few reviews behind them', () => {
    const few = app({ name: 'Y', rating: 5, reviews: 6 });
    expect(keys(few, app({ rating: 4 }))).not.toContain('rating');
    expect(appReasons(app(), few)[0]).toMatchObject({ key: 'rated' });
    expect(keys(app(), app({ rating: 4.4 }))).toContain('rating');
    expect(keys(app({ rating: 4.4 }), app())).not.toContain('rating');
  });

  it('never claims a badge or languages the other side is only silent about', () => {
    const x = app({ badge: true, languages: 20 });
    expect(keys(x, app({ badge: null, languages: null }))).toEqual([]);
    expect(keys(x, app({ badge: false, languages: 1 }))).toEqual(['badge', 'languages']);
  });

  it('calls different App Store categories different jobs, except pay later apps', () => {
    const [x, y] = [app({ listedUnder: 'Order tracking' }), app({ listedUnder: 'Subscriptions' })];
    expect(appReasons(x, y)[0]).toMatchObject({ key: 'job', want: 'order tracking' });
    expect(keys({ ...x, jobSlug: 'payments-and-bnpl' }, y)).toEqual([]);
  });

  it('compares how far two free plans go, in the words of the listings', () => {
    const x = app({ freeLines: ['Unlimited product and store reviews', 'Trust badges'] });
    const y = app({ name: 'Y', freeLines: ['24/7 support', 'Up to 500 orders'] });
    const z = app({ name: 'Z', freeLines: ['Up to 50 Monthly Orders'] });
    const plan = (a: AppFactSet, b: AppFactSet) =>
      appReasons(a, b).find((r) => r.key === 'free-plan')?.fact ?? null;
    expect(plan(x, y)).toBe(
      'Its free plan says “Unlimited product and store reviews”, Y’s says “Up to 500 orders”.',
    );
    expect(plan(y, z)).toContain('“Up to 500 orders”, Z’s says “Up to 50 Monthly Orders”');
    expect(plan(z, y)).toBeNull();
    // Unlimited previews are no answer to a cap on orders.
    expect(plan(app({ freeLines: ['Unlimited previews'] }), y)).toBeNull();
    expect(planCounts(['Up to 250 active profiles', '5K emails/month'])).toEqual(
      new Map([
        ['contacts', 250],
        ['emails', 5000],
      ]),
    );
  });

  it('gives what only one listing names a reason each when there is little else', () => {
    const onlyHere = ['reviews sorted by AI', '24/7 support'];
    const quotes = ['AI Smart Sorting', '24/7 chat and email support'];
    const x = app({ onlyHere, quotes });
    expect(appReasons(x, app({ name: 'Y' })).map((r) => [r.want, r.fact])).toEqual([
      [
        'reviews sorted by AI',
        'Its App Store listing says “AI Smart Sorting”. Y’s does not name this.',
      ],
      [
        '24/7 support',
        'Its App Store listing says “24/7 chat and email support”. Y’s does not name this.',
      ],
    ]);
    const busy = appReasons(x, app({ name: 'Y', model: 'paid', fromCents: 9900, rating: 4 }));
    expect(busy.filter((r) => r.key === 'features').map((r) => r.want)).toEqual([
      'reviews sorted by AI or 24/7 support',
    ]);
  });

  it('says once that one side leads in every industry', () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({
      slug: `i${i}`,
      name: `I${i}`,
      stores: 50,
      mine: 12,
      theirs: 1,
    }));
    expect(leadsEverywhere(rows)).toBe(true);
    expect(leadsEverywhere([...rows.slice(1), { ...rows[0]!, mine: 1 }])).toBe(false);
    const reasons = appReasons(app({ stores: 120 }), app({ name: 'Y', stores: 10 }), rows);
    expect(reasons.map((r) => r.key)).toEqual(['use']);
    expect(reasons[0]?.fact).toContain('It leads in every industry.');
  });

  it('counts an industry only when the lead is clear and the numbers are not tiny', () => {
    const row = (mine: number, theirs: number) => ({
      slug: 'pets',
      name: 'Pets',
      stores: 50,
      mine,
      theirs,
    });
    expect(leanings([row(12, 3)], 100, 100, 6)).toHaveLength(1);
    expect(leanings([row(5, 0)], 100, 100, 6)).toHaveLength(0);
    expect(leanings([row(12, 10)], 100, 100, 6)).toHaveLength(0);
    // 12 to 3 is what you expect when one is four times as common anyway.
    expect(leanings([row(12, 3)], 400, 100, 6)).toHaveLength(0);
  });
});

describe('reasons for a theme', () => {
  const theme = (over: Partial<ThemeFactSet> = {}): ThemeFactSet => ({
    name: 'X',
    vendor: 'V',
    stores: 10,
    scanned: 1000,
    curated: 8,
    priceCents: 40000,
    positivePct: 90,
    reviews: 100,
    onlyHere: [],
    presets: 3,
    ...over,
  });
  it('puts a free theme on price and a better reviewed one on reviews', () => {
    const [free, paid] = [
      theme({ name: 'Free', priceCents: 0, positivePct: 40 }),
      theme({ name: 'Paid', onlyHere: ['Animation', 'Sticky cart'] }),
    ];
    expect(themeReasons(free, paid).map((r) => r.key)).toEqual(['price']);
    const reasons = themeReasons(paid, free);
    expect(reasons.map((r) => r.key)).toEqual(['rating', 'features']);
    expect(reasons[1]?.want).toBe('a sticky cart built in');
  });
  it('needs a telling feature, not just a longer list', () => {
    expect(themeReasons(theme({ onlyHere: ['Animation'] }), theme())).toEqual([]);
  });
});

describe('verdicts on real pairs', () => {
  const of = async (pair: string) => {
    const { data } = await api.getComparison({ pair });
    return { data, v: verdict(data) };
  };

  it('splits Judge.me and Yotpo on facts and names the shared price', async () => {
    const { data, v } = await of('judgeme-vs-yotpo');
    expect(v.shape).toBe('split');
    expect(v.a[0]).toMatchObject({ key: 'rating' });
    expect(v.b.length).toBeGreaterThan(0);
    expect(v.same[0]).toBe('have a free plan and start at $15 a month after it');
    const rows = differences(data);
    expect(rows.map((r) => r.key)).not.toContain('price');
    expect(rows.find((r) => r.key === 'rating')?.best).toEqual({ side: 'a', word: 'Higher' });
    for (const r of rows) expect(r.a).not.toBe(r.b);
  });

  it('says when most stores of one run the other too', async () => {
    const { v } = await of('attentive-vs-klaviyo');
    expect(v.shape).toBe('together');
    expect(v.answer).toMatch(/^You may not have to choose: \d+ of the \d+ stores/);
    expect(v.watch.join(' ')).toContain('Free to install');
  });

  it('asks whether a paid theme is worth it over a free one', async () => {
    const { v } = await of('dawn-vs-prestige');
    expect(v.answer).toContain('worth $400 over Dawn, which is free');
    expect(v.a[0]).toMatchObject({ key: 'price', want: 'to pay nothing' });
  });

  it('gives every curated pair an answer, with no empty or broken wording', async () => {
    const { data } = await api.listComparisons({ limit: 200 });
    for (const c of data.items) {
      const { v } = await of(c.slug);
      const reasons = [...v.a, ...v.b];
      // A reason is something you can want, never a bare word such as "TikTok".
      for (const r of reasons) expect(r.want.trim().split(/\s+/).length, r.want).toBeGreaterThan(1);
      const text = [v.answer, ...v.watch, ...reasons.flatMap((r) => [r.want, r.fact])];
      // Lines quoted from a listing keep their own punctuation.
      for (const t of text.map((x) => x.replace(/“[^”]*”/g, '“…”'))) {
        expect(t, c.slug).not.toMatch(/undefined|null|NaN|—|→|·|\s{2}|\$0(?!\.)|\b(to|for) to\b/);
        expect(t.length, c.slug).toBeGreaterThan(1);
      }
      expect(v.a.length, c.slug).toBeLessThanOrEqual(4);
      if (v.shape === 'one-sided') expect(v.a.length === 0 || v.b.length === 0).toBe(true);
    }
  }, 60_000);
});

describe('questions about a pair', () => {
  it('answers each curated pair in whole sentences, without repeating a question', async () => {
    const { data } = await api.listComparisons({ limit: 200 });
    for (const link of data.items) {
      const { data: cmp } = await api.getComparison({ pair: link.slug });
      const list = pairQuestions(cmp, verdict(cmp));
      expect(list.length, link.slug).toBeGreaterThanOrEqual(2);
      expect(new Set(list.map((q) => q.q)).size, link.slug).toBe(list.length);
      for (const { q, a } of list) {
        expect(q, link.slug).toMatch(/\?$/);
        expect(a, `${link.slug}: ${q}`).toMatch(/[.”]$/);
        expect(a, `${link.slug}: ${q}`).not.toMatch(
          /undefined|null|NaN|\s{2}|\.\.|if you want \.|for \./,
        );
      }
    }
  }, 60_000);

  it('says which of the two is cheaper and which is used more', async () => {
    const { data: cmp } = await api.getComparison({ pair: 'judgeme-vs-loox' });
    const text = pairQuestions(cmp, verdict(cmp))
      .map((q) => `${q.q} ${q.a}`)
      .join('\n');
    expect(text).toContain('Judge.me has the lower paid price: $15 a month against $49.99.');
    expect(text).toMatch(/Which is used more, Judge\.me or Loox\? Judge\.me\./);
  });
});

describe('any two, without a page of their own', () => {
  const item = async (slug: string) =>
    (await api.listApps({ slugs: [slug], limit: 1 })).data.items[0]!;
  it('compares two apps for one job by the same rules as a full page', async () => {
    const [a, b] = [await item('fera'), await item('judgeme')];
    const v = quickVerdict(a, b)!;
    expect(v.a.map((r) => r.key)).toContain('price');
    expect(v.b.map((r) => r.want)).toContain('a free plan to start on');
    expect(quickFacts(a, b).map((r) => r.label)).toContain('Price');
  });
  it('says when the two do different jobs', async () => {
    const v = quickVerdict(await item('judgeme'), await item('klaviyo'))!;
    expect(v.shape).toBe('jobs');
    expect(v.answer).toContain('Judge.me is a reviews app, Klaviyo is an email or SMS app');
  });
  it('does not mix an app with a theme', async () => {
    const theme = (await api.listThemes({ limit: 1 })).data.items[0]!;
    expect(quickVerdict(await item('judgeme'), theme)).toBeNull();
  });
});

describe('alternatives', () => {
  it('offers a free start that is close, well rated and in use', async () => {
    const { data } = await api.getAlternatives({ slug: 'recharge' });
    expect(bestFree(data, options(data))?.slug).toBe('appstlesubscriptions');
    const { data: klaviyo } = await api.getAlternatives({ slug: 'klaviyo' });
    const free = bestFree(klaviyo, options(klaviyo))!;
    expect(free.listedUnder).toBe('Email marketing');
  });

  it('sorts the reasons someone may be looking, from facts about the original', async () => {
    const { data } = await api.getAlternatives({ slug: 'recharge' });
    const looking = lookingFor(data, options(data));
    const free = looking.find((l) => l.key === 'free');
    expect(free?.now).toBe('Recharge has no free plan.');
    expect(free?.picks[0]?.option.slug).toBe('appstlesubscriptions');
    for (const l of looking) expect(l.picks.length).toBeGreaterThan(0);
  });

  it('never says the original still has a price it does not', async () => {
    const { data } = await api.getAlternatives({ slug: 'judgeme' });
    for (const o of options(data)) {
      if (o.better.some((r) => r.want === 'the cheaper paid plan'))
        expect(o.still ?? '', o.name).not.toContain('the lower price');
    }
  });
});

describe('reading a listing', () => {
  it('knows the kinds of price', () => {
    const plan = (name: string, price_label: string, price_cents: number | null) => ({
      name,
      price_label,
      price_cents,
    });
    const model = (
      free_plan: boolean | null,
      from_cents: number | null,
      plans = [plan('', '', 1)],
    ) => priceModel({ free_plan, from_cents, plans });
    expect(model(true, 0, [])).toBe('free');
    expect(model(true, 0, [plan('Free', 'Free to install', 0)])).toBe('install');
    expect(model(true, 1500, [plan('Free', 'Free', 0), plan('Pro', '$15', 1500)])).toBe('freemium');
    expect(model(true, 1000, [plan('Development stores', 'Free', 0)])).toBe('limited');
    expect(model(true, 1000, [plan('Developer', 'Free', 0)])).toBe('limited');
    expect(model(false, 900)).toBe('paid');
    expect(model(null, null)).toBe('unknown');
  });

  it('compares words only when both listings can be read', () => {
    expect(
      listingTopics(['Email marketing, SMS, & WhatsApp that turn messages into sales']),
    ).toEqual(expect.arrayContaining(['WhatsApp messages', 'SMS messages']));
    const a = { lines: ['Referral program', 'SMS'], readable: true };
    expect(topicGap(a, { lines: ['SMS'], readable: true })).toEqual({
      a: ['a referral program'],
      b: [],
    });
    expect(topicGap(a, { lines: [], readable: false })).toBeNull();
    // Another word for it, or a name under "Works with", is enough not to call it missing.
    const tiktok = { lines: ['Google, Meta, TikTok syndication'], readable: true };
    expect(topicGap(tiktok, { lines: ['Meta & TikTokShop sync'], readable: true })?.a).toEqual([]);
    expect(
      topicGap(tiktok, { lines: [], worksWith: ['TikTok Advertising'], readable: true })?.a,
    ).toEqual([]);
  });

  it('shortens listing names without turning one app into another', () => {
    expect(plainAppName('Hulk Product Options, Variants')).toBe('Hulk Product Options');
    expect(plainAppName('Klarna On‑Site Messaging')).toBe('Klarna');
    expect(plainAppName('Klaviyo: Product Reviews')).toBe('Klaviyo Product Reviews');
    expect(plainAppName('C:Hub Customer Accounts')).toBe('C:Hub Customer Accounts');
  });
});
