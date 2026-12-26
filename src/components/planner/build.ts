/**
 * Which jobs and apps the planner offers, worked out from what the hand-picked stores run. Pure:
 * the page passes in API data. Tested in tests/unit/stack-planner.test.ts.
 */
import type {
  AppListItem,
  ComparisonLink,
  InsightApp,
  InsightJob,
  Insights,
} from '../../server/api/v1/types.ts';
import { firstPaid, freeStep, stepAt, type Pick, type Picks, type Step } from './plan.ts';

export interface Choice {
  slug: string;
  name: string;
  href: string;
  icon: string | null;
  /** Stores in the chosen industry that run it, and stores in every industry. */
  stores: number;
  overall: number;
  rating: number | null;
  steps: Step[];
  install: boolean;
}
export interface PlannerJob {
  slug: string;
  name: string;
  href: string;
  /** 0..1 of the stores in the chosen industry with an app for this job. */
  share: number;
  /** The app those stores use most, then others, a free one among them when there is one. */
  choices: Choice[];
  /** The comparison page of the two most used apps that have one. */
  compare: { href: string; a: string; b: string } | null;
}

/** Shopify's own apps without a paid plan: the listing only says "free". */
const FREE_FROM_SHOPIFY = new Set(['inbox', 'shopify-forms']);
/** Apps shown per job before the free one is added. */
const SHOWN = 4;
/** Jobs fewer stores cover than this are folded away. */
export const COMMON = 0.2;

const choiceOf = (a: InsightApp, stores: number, overall: number): Choice => {
  const free = FREE_FROM_SHOPIFY.has(a.app.slug);
  const steps = a.plans?.length ? a.plans : free ? [{ name: 'Free', cents: 0, limit: null }] : [];
  return {
    slug: a.app.slug,
    name: a.app.short_name,
    href: a.app.href,
    icon: a.app.icon_url,
    stores,
    overall,
    rating: a.rating,
    steps,
    install: steps.length === 0 && a.free_plan === true,
  };
};

/** An app that was asked for by name and is not among the most used: priced from its list entry. */
export function choiceFromList(a: AppListItem): Choice {
  const { free_plan, free_to_install, from_cents } = a.pricing;
  const steps: Step[] = [
    ...(free_plan && !free_to_install && from_cents
      ? [{ name: 'Free plan', cents: 0, limit: null }]
      : []),
    ...(from_cents ? [{ name: 'Paid plan', cents: from_cents, limit: null }] : []),
  ];
  return {
    slug: a.slug,
    name: a.short_name,
    href: a.href,
    icon: a.icon_url,
    stores: 0,
    overall: a.usage.stores,
    rating: a.rating,
    steps,
    install: steps.length === 0 && free_plan === true,
  };
}

function choices(
  here: InsightJob | undefined,
  all: InsightJob | undefined,
  want: ReadonlySet<string>,
): Choice[] {
  const overall = new Map(all?.apps.map((a) => [a.app.slug, a.stores]));
  const local = (here?.apps ?? []).map((a) =>
    choiceOf(a, a.stores, Math.max(a.stores, overall.get(a.app.slug) ?? 0)),
  );
  const known = new Set(local.map((c) => c.slug));
  const elsewhere = (all?.apps ?? [])
    .filter((a) => !known.has(a.app.slug))
    .map((a) => choiceOf(a, 0, a.stores));
  const pool = [...local, ...elsewhere];
  const shown = pool.slice(0, SHOWN);
  const free =
    pool.find((c) => FREE_FROM_SHOPIFY.has(c.slug)) ??
    (shown.some(freeStep) ? undefined : pool.find(freeStep));
  return pool.filter((c) => shown.includes(c) || c === free || want.has(c.slug));
}

/** The apps a plan can name without another lookup: twelve per job. */
export const knownApps = (...insights: readonly Insights[]): Set<string> =>
  new Set(insights.flatMap((d) => d.jobs.flatMap((j) => j.apps.map((a) => a.app.slug))));

/** Every job, the one most of these stores cover first. `here` is one industry, or the same as `all`. */
export function plannerJobs(
  here: Insights,
  all: Insights,
  pairs: readonly ComparisonLink[],
  /** Apps the plan names: always offered. `extra` holds the ones the insights do not carry. */
  want: ReadonlySet<string> = new Set(),
  extra: readonly AppListItem[] = [],
): PlannerJob[] {
  const local = new Map(here.jobs.map((j) => [j.category.slug, j]));
  const rare = all.jobs.filter((j) => !local.has(j.category.slug));
  const byPair = new Map(pairs.map((p) => [[p.a.slug, p.b.slug].sort().join(' '), p]));
  return [...here.jobs, ...rare].map((j) => {
    const { slug, name, href } = j.category;
    const mine = local.get(slug);
    const list = choices(
      mine,
      all.jobs.find((x) => x.category.slug === slug),
      want,
    );
    for (const a of extra) if (a.category?.slug === slug) list.push(choiceFromList(a));
    let compare: PlannerJob['compare'] = null;
    for (const [i, a] of list.entries())
      for (const b of list.slice(i + 1)) {
        const pair = byPair.get([a.slug, b.slug].sort().join(' '));
        if (pair) compare ??= { href: pair.href, a: a.name, b: b.name };
      }
    return { slug, name, href, share: mine?.share ?? 0, choices: list, compare };
  });
}

/** Jobs a store in the sample has an app for, on average. */
export const averageJobs = (jobs: readonly { share: number }[]): number =>
  Math.round(jobs.reduce((n, j) => n + j.share, 0));

// ---- The three ways a plan starts -------------------------------------------------------------
const pick = (c: Choice, on: boolean, cents?: number | null): Pick => ({
  on,
  app: c.slug,
  cents: stepAt(c, cents)?.cents ?? null,
});
const place = (jobs: readonly PlannerJob[], of: (j: PlannerJob, i: number) => Pick): Picks =>
  Object.fromEntries(jobs.map((j, i) => [j.slug, of(j, i)]));

/** The first `count` jobs, each with the app these stores use most. */
export const suggested = (jobs: readonly PlannerJob[], count: number): Picks =>
  place(jobs, (j, i) => pick(j.choices[0]!, i < count));

/** The choice that costs least to start with; the more used one wins a tie. */
export const cheapest = (j: PlannerJob): Choice =>
  j.choices.reduce((best, c) => {
    const [a, b] = [stepAt(best, null)?.cents ?? Infinity, stepAt(c, null)?.cents ?? Infinity];
    return b < a ? c : best;
  });

/** The jobs already ticked, with another app for each: the most used, or the cheapest. */
export const swapped = (jobs: readonly PlannerJob[], now: Picks, to: 'used' | 'low'): Picks =>
  place(jobs, (j) => pick(to === 'low' ? cheapest(j) : j.choices[0]!, now[j.slug]?.on ?? false));

/** A plan that names its apps (?apps=): exactly those, one per job. */
export function fromApps(
  jobs: readonly PlannerJob[],
  apps: readonly { slug: string; cents: number | null }[],
): Picks {
  return place(jobs, (j) => {
    for (const a of apps) {
      const c = j.choices.find((x) => x.slug === a.slug);
      if (c) return pick(c, true, a.cents);
    }
    return pick(j.choices[0]!, false);
  });
}

/** The apps a sent form names, so an unusual one is still offered when it is read. */
export const formApps = (sp: URLSearchParams): { slug: string; cents: null }[] =>
  [...sp].flatMap(([k, slug]) =>
    k.startsWith('app:') && /^[a-z0-9_-]{1,80}$/.test(slug) ? [{ slug, cents: null }] : [],
  );

/** The page's form sent without JavaScript: `on`, `app:<job>` and `plan:<job>` for every job. */
export function fromForm(jobs: readonly PlannerJob[], sp: URLSearchParams): Picks {
  const on = new Set(sp.getAll('on'));
  const picks = place(jobs, (j) => {
    const c = j.choices.find((x) => x.slug === sp.get(`app:${j.slug}`)) ?? j.choices[0]!;
    const cents = sp.get(`plan:${j.slug}`);
    return pick(c, on.has(j.slug), cents === null ? null : Number(cents));
  });
  const start = sp.get('start');
  return start === 'used' || start === 'low' ? swapped(jobs, picks, start) : picks;
}

export const samePicks = (a: Picks, b: Picks): boolean =>
  Object.keys(a).every((job) => {
    const [x, y] = [a[job]!, b[job]];
    return x.on === (y?.on ?? false) && (!x.on || (x.app === y?.app && x.cents === y.cents));
  });

/** The chosen apps in the order of the list. */
export const chosen = (jobs: readonly PlannerJob[], picks: Picks) =>
  jobs.flatMap((job) => {
    const p = picks[job.slug];
    const app = p?.on ? job.choices.find((c) => c.slug === p.app) : undefined;
    return p && app ? [{ job, app, cents: p.cents }] : [];
  });

/** The apps for the address; the price is only named when it is not the app's cheapest. */
export const addressApps = (jobs: readonly PlannerJob[], picks: Picks) =>
  chosen(jobs, picks).map(({ app, cents }) => ({
    slug: app.slug,
    cents: cents === (stepAt(app, null)?.cents ?? null) ? null : cents,
  }));

// ---- What apps cost, job by job ---------------------------------------------------------------
export interface JobPrices {
  slug: string;
  name: string;
  href: string;
  share: number;
  /** Apps with a listed monthly price, of those most used for the job. */
  priced: number;
  free: number;
  /** The middle one of their first paid plans, in cents. */
  middle: number | null;
  low: number | null;
  high: number | null;
}
/** Below this many priced apps the middle one says little. */
const MIN_PRICED = 3;
export function jobPrices(all: Insights): JobPrices[] {
  return all.jobs.map((j) => {
    const apps = j.apps.map((a) => choiceOf(a, a.stores, a.stores)).filter((c) => c.steps.length);
    const paid = apps.flatMap((c) => firstPaid(c)?.cents ?? []).sort((a, b) => a - b);
    const enough = paid.length >= MIN_PRICED;
    return {
      slug: j.category.slug,
      name: j.category.name,
      href: j.category.href,
      share: j.share,
      priced: apps.length,
      free: apps.filter(freeStep).length,
      middle: enough ? paid[Math.floor((paid.length - 1) / 2)]! : null,
      low: enough ? paid[0]! : null,
      high: enough ? paid[paid.length - 1]! : null,
    };
  });
}
