/**
 * What the app and category pages say in words: "a good fit if", "think twice if", and the
 * questions people ask. Checked on the seeded data, so a change in the wording rules shows up as a
 * sentence nobody would write.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { aStore, appFit, median, strongIn, usual } from '../../src/components/apps/fit.ts';
import { jobFor } from '../../src/components/apps/jobs.ts';
import { pickAnswers } from '../../src/components/apps/picks.ts';
import { appQuestions, jobQuestions } from '../../src/components/apps/questions.ts';
import { byRivalry, options, runTogether } from '../../src/components/compare/alternatives.ts';
import { alternativeQuestions } from '../../src/components/compare/questions.ts';
import { lookingFor } from '../../src/components/compare/alternatives.ts';
import { faqPage, type Question } from '../../src/lib/seo.ts';
import { setup } from './helpers/db.ts';

const { db, api } = setup();
afterAll(() => db.close());

async function load(slug: string) {
  const { data: detail } = await api.getApp({ slug, stores_limit: 24 });
  const cat = detail.app.category!;
  const [{ data: usage }, { data: list }, { data: category }, { data: alt }] = await Promise.all([
    api.getAppUsage({ slug }),
    api.listApps({ category: cat.slug, sort: 'usage', limit: 100 }),
    api.getAppCategory({ slug: cat.slug }),
    api.getAlternatives({ slug, kind: 'app' }),
  ]);
  return { detail, usage, peers: list.items, category, alt, job: jobFor(cat) };
}

/** No holes, no doubled words, and every sentence ends. */
function readsWell(text: string) {
  expect(text).not.toMatch(/undefined|null|NaN|\$0(?![.\d])|\s{2}|\s[.,]|\.\.|\bthe the\b| ,/);
  expect(text.trim()).toMatch(/[.?”)]$/);
  expect(text.length).toBeLessThan(420);
}
const questionsReadWell = (list: readonly Question[]) => {
  expect(new Set(list.map((q) => q.q)).size).toBe(list.length);
  for (const { q, a } of list) {
    expect(q).toMatch(/\?$/);
    readsWell(a);
  }
};

const SLUGS = [
  'judgeme',
  'klaviyo',
  'loox',
  'rebuy',
  'recharge',
  'helpdesk',
  'retention-com',
  'afterpay-messaging',
  'global-e-crossborder',
  'app25967',
];

describe('is it right for you', () => {
  it('takes the middle of a list and the usual price of a job', async () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 10])).toBe(2.5);
    const { peers } = await load('judgeme');
    const norm = usual(peers);
    expect(norm.price).toBeGreaterThan(0);
    expect(norm.rating).toBeGreaterThan(4);
    expect(usual(peers.slice(0, 2)).price).toBeNull();
  });

  it('gives an article that fits the word', () => {
    expect(aStore([{ slug: 'electronics', name: 'Electronics' }])).toBe('an electronics store');
    expect(
      aStore([
        { slug: 'beauty', name: 'Beauty' },
        { slug: 'pets', name: 'Pets' },
      ]),
    ).toBe('a beauty or pet store');
  });

  it('says what speaks for Judge.me, and warns of a high price elsewhere', async () => {
    const judge = await load('judgeme');
    const fit = appFit(judge.detail.app, judge.job, judge.peers, judge.usage, judge.category);
    expect(fit.yes.map((p) => p.key)).toEqual(expect.arrayContaining(['free', 'rated']));
    expect(fit.but.map((p) => p.key)).not.toContain('dear');
    const loox = await load('loox');
    expect(
      appFit(loox.detail.app, loox.job, loox.peers, loox.usage, loox.category).but.map(
        (p) => p.key,
      ),
    ).toContain('dear');
  });

  it('never invents a price or a rating it does not have', async () => {
    const { detail, job, peers, usage, category } = await load('rebuy');
    const fit = appFit(detail.app, job, peers, usage, category);
    expect(fit.but.map((p) => p.key)).toEqual(expect.arrayContaining(['no-price', 'no-rating']));
    expect(fit.yes.map((p) => p.key)).not.toContain('rated');
  });

  it('reads well for apps of every kind', async () => {
    for (const slug of SLUGS) {
      const { detail, job, peers, usage, category } = await load(slug);
      const fit = appFit(detail.app, job, peers, usage, category);
      expect(fit.yes.length, slug).toBeLessThanOrEqual(3);
      expect(fit.but.length, slug).toBeLessThanOrEqual(3);
      for (const p of [...fit.yes, ...fit.but]) {
        expect(p.when, slug).toMatch(/^(you|price|ratings) /);
        readsWell(p.why);
      }
      for (const i of strongIn(usage)) expect(i.share).toBeGreaterThan(usage.share);
    }
  });
});

describe('questions', () => {
  it('answers what people ask about an app, from its own facts', async () => {
    for (const slug of SLUGS) {
      const { detail, usage, job, peers, alt } = await load(slug);
      const rivals = byRivalry(options(alt), detail.app.usage.stores);
      const free =
        pickAnswers(peers.filter((a) => a.slug !== slug)).find((p) => p.key === 'free')?.app ??
        null;
      const list = appQuestions({ detail, usage, job, rivals, free });
      expect(list.length, slug).toBeGreaterThanOrEqual(2);
      questionsReadWell(list);
      const count = list.find((q) => q.q.startsWith('How many stores use'));
      expect(count?.a).toContain(`${detail.app.usage.stores.toLocaleString('en-US')} of the`);
      if (!detail.app.pricing.from_cents)
        expect(list.map((q) => q.a).join(' '), slug).not.toContain('Paid plans start at $0');
    }
  });

  it('answers what people ask about a kind of app', async () => {
    const { data } = await api.listAppCategories({});
    for (const cat of data.items.filter((c) => c.app_count >= 3 && c.store_count >= 5)) {
      const [{ data: list }, { data: detail }] = await Promise.all([
        api.listApps({ category: cat.slug, sort: 'usage', limit: 100 }),
        api.getAppCategory({ slug: cat.slug }),
      ]);
      const got = jobQuestions({
        job: jobFor(cat),
        apps: list.items,
        detail,
        picks: pickAnswers(list.items),
      });
      expect(got.length, cat.slug).toBeGreaterThanOrEqual(2);
      questionsReadWell(got);
    }
  });

  it('answers what people ask about alternatives, and never calls a companion a replacement', async () => {
    for (const slug of [...SLUGS, 'prestige', 'dawn']) {
      const { data: alt } = await api.getAlternatives({ slug });
      const opts = options(alt);
      const own = alt.app?.usage.stores ?? alt.theme!.usage.stores;
      const looking = lookingFor(alt, opts);
      questionsReadWell(alternativeQuestions(alt, opts, looking, []));
      if (opts.filter((o) => !runTogether(o, own)).length >= 2 && alt.app)
        for (const l of looking)
          expect(runTogether(l.picks[0]!.option, own), `${slug} ${l.key}`).toBe(false);
    }
  });

  it('puts the visible text into the structured data', () => {
    const node = faqPage([{ q: 'Is it free?', a: 'Yes.', href: '/x', linkLabel: 'More' }]);
    expect(node).toEqual({
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Is it free?',
          acceptedAnswer: { '@type': 'Answer', text: 'Yes.' },
        },
      ],
    });
  });
});
