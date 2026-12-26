import { afterAll, describe, expect, it } from 'vitest';
import {
  addressApps,
  averageJobs,
  cheapest,
  chosen,
  formApps,
  fromApps,
  fromForm,
  jobPrices,
  knownApps,
  plannerJobs,
  samePicks,
  suggested,
  swapped,
} from '../../src/components/planner/build.ts';
import { COST_NOTES } from '../../src/components/planner/notes.ts';
import {
  PLANNER_INSIGHTS,
  PLANNER_PAIRS,
  PLANNER_STORES,
} from '../../src/components/planner/inputs.ts';
import {
  dollars,
  freeStep,
  leftOut,
  planHref,
  planText,
  priceLine,
  priceShort,
  readApps,
  stepAt,
  stepLabel,
  totals,
  type Line,
} from '../../src/components/planner/plan.ts';
import { JOB_NAMES } from '../../src/lib/jobs.ts';
import { planLimitLine, planSteps } from '../../src/server/repo/plan-steps.ts';
import { get, setup } from './helpers/db.ts';

const { db, api, http } = setup();
afterAll(() => db.close());

const plan = (name: string, label: string, cents: number, features: string[] = [], more = {}) => ({
  name,
  price_label: label,
  price_cents: cents,
  period: cents ? 'month' : null,
  trial_days: null,
  features,
  ...more,
});
const steps = (plans: object[], from: number | null = null) =>
  planSteps(JSON.stringify(plans), from);
const free = { name: 'Free', cents: 0, limit: 'Up to 50 orders' };
const line = (name: string, list: Line['steps'], cents: number | null, install = false): Line => ({
  name,
  steps: list,
  cents,
  install,
});

describe('plans a live store can choose', () => {
  it('puts the free plan first, then the paid ones by price', () => {
    expect(
      steps([
        plan('GROWTH', '$119', 11900, ['Up to 1,500 Orders/Month']),
        plan('FREE FOREVER', 'Free', 0, ['Up to 50 orders per month']),
        plan('Essential', '$19', 1900),
        plan('Essential, yearly', '$190', 19000, [], { period: 'year' }),
      ]),
    ).toEqual([
      { name: 'Free forever', cents: 0, limit: 'Up to 50 orders per month' },
      { name: 'Essential', cents: 1900, limit: null },
      { name: 'Growth', cents: 11900, limit: 'Up to 1,500 orders a month' },
    ]);
  });

  it('does not call a development plan, a trial or a bare "Free to install" free', () => {
    const paid = plan('Basic', '$10', 1000);
    for (const p of [
      plan('Development stores', 'Free', 0),
      plan('Free - Dev Stores', 'Free', 0),
      plan('Draft Mode', 'Free', 0),
      plan('Explorer', 'Free to install', 0, ['7-day free trial'], { trial_days: 7 }),
      plan('Pilot', 'Free to install', 0, ['One', 'Two']),
    ])
      expect(steps([p, paid]).map((s) => s.cents)).toEqual([1000]);
    expect(steps([plan('Free', 'Free to install', 0)])).toEqual([]);
    // Klaviyo: installed for free, with a real free plan next to the paid ones.
    expect(
      steps([plan('Free', 'Free to install', 0, ['Forms', 'Up to 250 active profiles']), paid])[0],
    ).toEqual({ name: 'Free', cents: 0, limit: 'Up to 250 active profiles' });
  });

  it('keeps the one price a listing has when no plan is monthly, and nothing without a listing', () => {
    expect(planSteps(null, 900)).toEqual([{ name: 'Paid plan', cents: 900, limit: null }]);
    expect(planSteps(null, null)).toEqual([]);
  });

  it('only takes a line that caps the use of a plan as its limit', () => {
    expect(planLimitLine(['Live chat', '50 tickets per month included'])).toBe(
      '50 tickets per month included',
    );
    for (const other of [
      'Up to 500 customer support agents',
      'AI exchange agent for +17% exchange rate',
      'Unlimited orders',
      '24/7 support for orders',
    ])
      expect(planLimitLine([other])).toBeNull();
  });
});

describe('the sums', () => {
  const okendo = [free, { name: 'Essential', cents: 1900, limit: null }];
  const gorgias = [{ name: 'Starter', cents: 1000, limit: null }];

  it('adds the chosen plans, the first paid ones, and the theme once', () => {
    const t = totals([line('Okendo', okendo, 0), line('Gorgias', gorgias, 1000)], 40000);
    expect(t).toMatchObject({ apps: 2, monthly: 1000, grown: 2900, year: 52000 });
    expect(leftOut(t)).toBe('');
    expect(totals([])).toMatchObject({ apps: 0, monthly: 0, year: 0 });
  });

  it('names what has no price instead of counting it as free', () => {
    const t = totals([line('Rebuy', [], null), line('Attentive', [], null, true)]);
    expect(t.monthly).toBe(0);
    expect(leftOut(t)).toBe(
      'We found no monthly price for Rebuy, so it is not in this total. Attentive is free to install; check what it charges for use.',
    );
  });

  it('writes prices the same way everywhere', () => {
    expect(priceLine({ steps: okendo, install: false })).toBe('Free plan, then from $19 a month');
    expect(priceShort({ steps: okendo, install: false })).toBe('Free, then $19 a month');
    expect(priceLine({ steps: gorgias, install: false })).toBe('From $10 a month');
    expect(priceLine({ steps: [], install: true })).toBe('Free to install');
    expect(priceLine({ steps: [], install: false })).toBe('Price not listed');
    expect(stepLabel(free)).toBe('Free plan');
    expect(stepLabel({ ...free, name: 'Starter' })).toBe('Starter, free');
    expect(stepLabel(gorgias[0]!)).toBe('Starter, $10');
    expect(stepLabel({ ...gorgias[0]!, name: 'Basic plan' })).toBe('Basic, $10');
    expect(dollars(1499 * 3)).toBe('$45');
  });

  it('falls back to the cheapest plan when a price is gone', () => {
    expect(stepAt({ steps: okendo, install: false }, 1900)?.name).toBe('Essential');
    expect(stepAt({ steps: okendo, install: false }, 777)?.name).toBe('Free');
    expect(stepAt({ steps: [], install: false }, 777)).toBeNull();
  });
});

describe('the address', () => {
  it('names every app, and a price only when it is not the cheapest', () => {
    const href = planHref({
      industry: 'beauty',
      apps: [{ slug: 'klaviyo' }, { slug: 'yotpo', cents: 1500 }],
      theme: 'prestige',
    });
    expect(href).toBe('/stack-planner?for=beauty&apps=klaviyo,yotpo.1500&theme=prestige');
    expect(readApps(new URL(href, 'https://x.y').searchParams.get('apps')!)).toEqual([
      { slug: 'klaviyo', cents: null },
      { slug: 'yotpo', cents: 1500 },
    ]);
    expect(planHref({ industry: null, apps: [] })).toBe('/stack-planner?apps=');
  });

  it('ignores what is not an app, twice the same one, and endless lists', () => {
    expect(readApps('Klaviyo, klaviyo,<script>,../x,a.b.c,')).toEqual([
      { slug: 'klaviyo', cents: null },
    ]);
    expect(readApps(Array.from({ length: 99 }, (_, i) => `a${i}`).join(','))).toHaveLength(40);
    expect(readApps('')).toEqual([]);
  });
});

describe('the plan the page opens with', async () => {
  const all = (await api.getInsights(PLANNER_INSIGHTS)).data;
  const pairs = (await api.listComparisons(PLANNER_PAIRS)).data.items;
  const industries = await Promise.all(
    all.industries.map(async (i) => ({
      slug: i.slug,
      here: (await api.getInsights({ ...PLANNER_INSIGHTS, category: i.slug })).data,
    })),
  );
  const lines = (jobs: ReturnType<typeof plannerJobs>, picks: ReturnType<typeof suggested>) =>
    chosen(jobs, picks).map(({ app, cents }) => ({ ...app, cents }));

  it('gives every industry a short list of jobs, most common first, with real alternatives', () => {
    for (const { slug, here } of [{ slug: 'all', here: all }, ...industries]) {
      const jobs = plannerJobs(here, all, pairs);
      const n = averageJobs(here.jobs);
      expect(n, slug).toBeGreaterThanOrEqual(4);
      expect(n, slug).toBeLessThanOrEqual(9);
      expect(jobs.map((j) => j.share)).toEqual(jobs.map((j) => j.share).sort((a, b) => b - a));
      expect(jobs).toHaveLength(all.jobs.length);
      for (const j of jobs) {
        const slugs = j.choices.map((c) => c.slug);
        expect(slugs.length, j.slug).toBeGreaterThan(0);
        expect(slugs.length, j.slug).toBeLessThanOrEqual(5);
        expect(new Set(slugs).size).toBe(slugs.length);
        // The one these stores use most comes first, and a free one is there when we know one.
        const local = here.jobs.find((x) => x.category.slug === j.slug);
        if (local) expect(slugs[0]).toBe(local.apps[0]!.app.slug);
        const source = all.jobs.find((x) => x.category.slug === j.slug)!;
        if (source.apps.some((a) => a.plans?.some((p) => p.cents === 0)))
          expect(
            j.choices.some((c) => freeStep(c)),
            `${slug} ${j.slug}`,
          ).toBe(true);
      }
      // The suggested jobs can always be swapped and most of them have a price.
      for (const j of jobs.slice(0, n)) expect(j.choices.length).toBeGreaterThanOrEqual(3);
      const t = totals(lines(jobs, suggested(jobs, n)));
      expect(t.apps).toBe(n);
      expect(t.unpriced.length, slug).toBeLessThan(n / 2);
    }
  });

  it('swaps every ticked job to the cheapest app and leaves the rest alone', () => {
    const jobs = plannerJobs(all, all, pairs);
    const start = suggested(jobs, 6);
    const low = swapped(jobs, start, 'low');
    expect(totals(lines(jobs, low)).monthly).toBeLessThanOrEqual(
      totals(lines(jobs, start)).monthly,
    );
    expect(lines(jobs, low)).toHaveLength(6);
    expect(samePicks(swapped(jobs, low, 'used'), start)).toBe(true);
    for (const j of jobs) expect(j.choices).toContain(cheapest(j));
  });

  it('reads its own address back, unusual apps included', () => {
    const rare = all.jobs[1]!.apps.at(-1)!.app.slug;
    const asked = readApps(`klaviyo.2000,${rare},not-an-app`);
    const want = new Set(asked.map((a) => a.slug));
    expect(knownApps(all).has(rare)).toBe(true);
    const jobs = plannerJobs(all, all, pairs, want);
    const picks = fromApps(jobs, asked);
    expect(chosen(jobs, picks).map((c) => c.app.slug)).toEqual(['klaviyo', rare]);
    expect(addressApps(jobs, picks)).toEqual([
      { slug: 'klaviyo', cents: 2000 },
      { slug: rare, cents: null },
    ]);
    // The same plan sent as a form, the way a browser without JavaScript does it.
    const sp = new URLSearchParams([
      ['form', '1'],
      ['on', 'email-and-sms'],
      ['app:email-and-sms', 'klaviyo'],
      ['plan:email-and-sms', '2000'],
      ['app:reviews', 'judgeme'],
      ['app:nope', '<b>'],
    ]);
    expect(formApps(sp).map((a) => a.slug)).toEqual(['klaviyo', 'judgeme']);
    const sent = chosen(jobs, fromForm(jobs, sp));
    expect(sent.map((c) => [c.app.slug, c.cents])).toEqual([['klaviyo', 2000]]);
  });

  it('writes the plan as plain text with a link per app', () => {
    const jobs = plannerJobs(all, all, pairs);
    const picks = fromApps(jobs, readApps('klaviyo.1500,judgeme,rebuy'));
    const text = planText({
      title: 'App plan for my store',
      lines: chosen(jobs, picks).map(({ job, app, cents }) => ({ ...app, cents, job: job.name })),
      theme: { name: 'Prestige', cents: 40000, href: '/themes/prestige' },
      origin: 'https://example.com',
      href: planHref({ industry: null, apps: addressApps(jobs, picks), theme: 'prestige' }),
    });
    expect(text).toContain(
      'Email and SMS: Klaviyo, $15 a month (SMS), https://example.com/apps/klaviyo',
    );
    expect(text).toContain('Reviews: Judge.me, free plan, https://example.com/apps/judgeme');
    expect(text).toContain('Rebuy, price not listed');
    expect(text).toContain('Total: $15 a month, $580 in the first year');
    expect(text).toContain('&theme=prestige');
  });

  it('only gives a middle price when enough apps list one', () => {
    const prices = jobPrices(all);
    expect(prices.filter((p) => p.middle !== null).length).toBeGreaterThan(15);
    for (const p of prices) {
      expect(p.free).toBeLessThanOrEqual(p.priced);
      if (p.middle !== null) {
        expect(p.low!).toBeLessThanOrEqual(p.middle);
        expect(p.middle).toBeLessThanOrEqual(p.high!);
      }
    }
  });

  it('has notes only for jobs that exist, and stores to start from', async () => {
    for (const slug of Object.keys(COST_NOTES)) expect(JOB_NAMES[slug], slug).toBeTruthy();
    const { data } = await api.listStores({ ...PLANNER_STORES, category: 'beauty' });
    expect(data.items.length).toBeGreaterThan(4);
  });
});

describe('GET /insights?plans=true', () => {
  it('adds the plans only when asked', async () => {
    const plain = (await api.getInsights({ per_job: 1 })).data.jobs[0]!.apps[0]!;
    expect(plain.plans).toBeUndefined();
    const res = await get(http, '/api/v1/insights?per_job=1&plans=true');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { jobs: { apps: { plans: unknown[] }[] }[] } };
    expect(body.data.jobs[0]!.apps[0]!.plans.length).toBeGreaterThan(1);
  });
});
