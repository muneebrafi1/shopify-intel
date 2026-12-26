/**
 * What /apps/for/<industry> says, worked out from getInsights({ category }), the App Store facts of
 * the apps it names (listApps) and the stores themselves. Pure functions, tested in
 * tests/unit/industry-pages.test.ts.
 */
import { JOBS } from '~/components/apps/jobs';
import { hasFreePlan } from '~/components/apps/picks';
import { jobDifferences } from '~/components/stores/industries';
import { appPrice, inWords, joinList } from '~/components/stores/words';
import { formatPrice, pluralize } from '~/lib/format';
import { PRICE_UNKNOWN } from '~/lib/listing';
import type { Question } from '~/lib/seo';
import type {
  AppListItem,
  ComparisonLink,
  InsightApp,
  InsightJob,
  Insights,
  StoreListItem,
} from '~/server/api/v1/types';
import { aTradeStore, pct, tradeStores, upper } from './words';

const jobOne = (j: InsightJob) => JOBS[j.category.slug]?.one ?? 'an app for this';
type Pair = Pick<ComparisonLink, 'href' | 'a' | 'b'>;
type Facts = ReadonlyMap<string, AppListItem>;

// ---- The board: what they run for each job ------------------------------------------------------
export interface BoardRow {
  job: InsightJob;
  /** The most used apps, at most two. */
  apps: InsightApp[];
  /** A comparison page of those two. */
  compare: string | null;
}
/** Jobs at least a fifth of the stores cover, the most common first; the others in `rest`. */
export function board(
  data: Insights,
  pairs: readonly Pair[],
): { rows: BoardRow[]; rest: InsightJob[] } {
  const common = data.jobs.filter((j) => j.share >= 0.2 && j.stores >= 5);
  const rows = (common.length >= 5 ? common : data.jobs.slice(0, 5)).slice(0, 10).map((job) => {
    const apps = job.apps.slice(0, 2);
    const [a, b] = apps.map((x) => x.app.slug);
    const pair = pairs.find(
      (p) => (p.a.slug === a && p.b.slug === b) || (p.a.slug === b && p.b.slug === a),
    );
    return { job, apps, compare: pair?.href ?? null };
  });
  return {
    rows,
    rest: data.jobs.filter((j) => j.stores >= 3 && !rows.some((r) => r.job === j)),
  };
}

// ---- The answer -------------------------------------------------------------------------------
const medianText = (m: number) => (Number.isInteger(m) ? `${m}` : `${m - 0.5} or ${m + 0.5}`);

export function appsAnswer(data: Insights, stores: string): string {
  const store = stores.replace(/s$/, '');
  const of = data.sample.stores;
  const [first, second] = data.jobs.filter((j) => j.category.slug !== 'privacy-and-security');
  const out: string[] = [];
  const lead = first?.apps[0];
  if (first && lead)
    out.push(
      `${lead.app.short_name} is on ${lead.stores} of the ${of} ${stores} we checked${lead.share >= 0.5 ? ', more than any other app' : ''}.`,
    );
  if (second?.apps[0]) {
    const [a, b] = second.apps;
    const what = JOBS[second.category.slug]?.plural ?? second.category.name;
    out.push(
      b && b.stores >= a!.stores * 0.75
        ? `For ${what} they split between ${a!.app.short_name} (${a!.stores}) and ${b.app.short_name} (${b.stores}).`
        : `Next come ${what}, mostly ${a!.app.short_name} (${a!.stores}).`,
    );
  }
  const { median, overall_median } = data.apps_per_store;
  const gap = Math.round(median - overall_median);
  out.push(
    `A typical ${store} runs ${medianText(median)} apps we can see${gap === 0 ? '' : `, ${inWords(Math.abs(gap))} ${gap > 0 ? 'more' : 'fewer'} than usual`}.`,
  );
  return out.join(' ');
}

// ---- What is different here --------------------------------------------------------------------
/** The largest difference in one sentence, or null when the trade looks like the rest. */
export function differenceLine(data: Insights, stores: string): string | null {
  const [top] = jobDifferences(data);
  if (!top) return null;
  return `${pct(top.share)} of ${stores} run ${jobOne(top)}, against ${pct(top.overall_share)} of all the stores we picked.`;
}

/** The job a trade covers much more than the others do, for a link to its page. */
export function trait(
  jobs: readonly { category: { slug: string; name: string }; stores: number; share: number }[],
  overall: readonly { category: { slug: string }; share: number }[],
): string | null {
  const usual = new Map(overall.map((j) => [j.category.slug, j.share]));
  const [top] = jobs
    .filter((j) => j.stores >= 5)
    .map((j) => ({ j, gap: j.share - (usual.get(j.category.slug) ?? 0) }))
    .sort((a, b) => b.gap - a.gap);
  return top && top.gap >= 0.03 ? `${top.j.category.name}: ${pct(top.j.share)}` : null;
}

// ---- What the usual set costs ------------------------------------------------------------------
export interface CostRow {
  job: InsightJob;
  app: InsightApp;
  /** "From $15 a month", "Free to install", "Price not listed". */
  price: string;
  cents: number | null;
  /** An app of these stores with a free plan for the job; null when none of the leaders has one. */
  free: InsightApp | null;
}
export interface Cost {
  rows: CostRow[];
  cents: number;
  unlisted: number;
  freeJobs: number;
}
/** The jobs at least a third of the stores cover, each with its most used app and what it costs. */
export function usualCost(data: Insights, facts: Facts): Cost {
  const common = data.jobs.filter((j) => j.share >= 1 / 3);
  const jobs = (common.length >= 4 ? common : data.jobs.slice(0, 4)).slice(0, 7);
  const rows = jobs.flatMap((job): CostRow[] => {
    const app = job.apps[0];
    if (!app) return [];
    const p = facts.get(app.app.slug)?.pricing;
    const cents = p?.from_cents && p.from_cents > 0 ? p.from_cents : null;
    const free = job.apps.slice(0, 3).find((a) => {
      const pricing = facts.get(a.app.slug)?.pricing;
      return !!pricing && hasFreePlan(pricing);
    });
    return [
      {
        job,
        app,
        cents,
        price: cents
          ? `${formatPrice(cents)} a month`
          : p?.free_plan
            ? 'Free to install'
            : PRICE_UNKNOWN,
        free: free ?? null,
      },
    ];
  });
  return {
    rows,
    cents: rows.reduce((n, r) => n + (r.cents ?? 0), 0),
    unlisted: rows.filter((r) => r.price === PRICE_UNKNOWN).length,
    freeJobs: rows.filter((r) => r.free).length,
  };
}
const roughly = (cents: number) => formatPrice(Math.round(cents / 100) * 100);
export const costTotal = (c: Cost): string => `From ${roughly(c.cents)} a month`;
export function costLine(c: Cost, stores: string): string {
  const n = c.rows.length;
  const missing = c.unlisted
    ? `, not counting ${c.unlisted === 1 ? 'one app that lists' : `${inWords(c.unlisted)} apps that list`} no price`
    : '';
  const paid = `On their lowest paid plans, the most used apps for the ${inWords(n)} jobs ${stores} cover most come to ${roughly(c.cents)} a month${missing}.`;
  const free =
    c.freeJobs === n
      ? 'Every one of these jobs can start on a free plan.'
      : c.freeJobs > 0
        ? `${upper(inWords(c.freeJobs))} of the ${inWords(n)} jobs can start on a free plan.`
        : '';
  return [paid, free].filter(Boolean).join(' ');
}

// ---- Three real set-ups -------------------------------------------------------------------------
export interface SetUp {
  role: string;
  store: StoreListItem;
}
/** A light, a typical and a heavy store, chosen among stores with a real picture. */
export function threeSetUps(
  stores: readonly StoreListItem[],
  median: number,
  showable: (s: StoreListItem) => boolean,
): SetUp[] {
  const real = stores.filter(
    (s) => s.preview && !s.preview.image.is_placeholder && s.app_count >= 2 && showable(s),
  );
  const pool = (
    real.length >= 3 ? real : stores.filter((s) => s.preview && s.app_count >= 2)
  ).slice();
  const counts = stores.map((s) => s.app_count).sort((a, b) => a - b);
  const at = (part: number) => counts[Math.floor((counts.length - 1) * part)] ?? median;
  // The store closest to a number of apps, the ones we can name most apps of first.
  const taken = new Set<StoreListItem>();
  const near = (target: number) => {
    const [s] = pool
      .filter((x) => !taken.has(x))
      .sort((a, b) => Math.abs(a.app_count - target) - Math.abs(b.app_count - target));
    if (s) taken.add(s);
    return s;
  };
  const typical = near(median);
  const light = near(Math.max(2, at(0.12)));
  const heavy = near(at(0.92));
  if (!light || !typical || !heavy) return [];
  if (!(light.app_count < typical.app_count && typical.app_count < heavy.app_count)) return [];
  return [
    { role: 'Light', store: light },
    { role: 'Typical', store: typical },
    { role: 'Heavy', store: heavy },
  ];
}
/** The middle half of the stores by number of apps: "between 5 and 12". */
export function middleHalf(stores: readonly { app_count: number }[]): [number, number] | null {
  if (stores.length < 12) return null;
  const v = stores.map((s) => s.app_count).sort((a, b) => a - b);
  return [v[Math.floor(v.length * 0.25)]!, v[Math.floor(v.length * 0.75)]!];
}

// ---- Questions ----------------------------------------------------------------------------------
export function appQuestions(input: {
  data: Insights;
  facts: Facts;
  cost: Cost;
  spread: [number, number] | null;
  pairs: readonly Pair[];
}): Question[] {
  const { data, facts, cost, spread, pairs } = input;
  const industry = data.industry!;
  const stores = tradeStores(industry);
  const store = aTradeStore(industry);
  const of = data.sample.stores;
  const out: Question[] = [];

  const top = data.jobs
    .flatMap((j) => j.apps.slice(0, 2))
    .sort((a, b) => b.stores - a.stores)
    .slice(0, 3);
  if (top.length === 3)
    out.push({
      q: `Which Shopify apps do most ${stores} use?`,
      a: `${joinList(top.map((a) => `${a.app.short_name} (${pct(a.share)})`))} are the ones we found most, on ${of} ${stores}.`,
    });
  const { median } = data.apps_per_store;
  if (spread)
    out.push({
      q: `How many apps does ${store} need?`,
      a: `Half of the ${of} we checked run between ${spread[0]} and ${spread[1]} apps we can see, and the one in the middle runs ${medianText(median)}.`,
      href: `/stack-planner?for=${industry.slug}`,
      linkLabel: 'Plan your own set',
    });
  if (cost.rows.length >= 4)
    out.push({
      q: `What do apps cost ${store} a month?`,
      a: `${costLine(cost, 'they')} Most prices rise with orders or contacts.`,
    });

  const reviews = data.jobs.find((j) => j.category.slug === 'reviews');
  if (reviews && reviews.apps.length >= 2 && reviews.apps[0]!.stores >= 3) {
    const [a, b] = reviews.apps as [InsightApp, InsightApp];
    const [x, y] = [facts.get(a.app.slug), facts.get(b.app.slug)];
    const rated = (f?: AppListItem) =>
      f?.rating && (f.reviews ?? 0) >= 50 ? f.rating.toFixed(1) : null;
    const [rx, ry] = [rated(x), rated(y)];
    const names = `${a.app.short_name} and ${b.app.short_name}`;
    const ratings =
      rx && ry
        ? rx === ry
          ? ` Both are rated ${rx} on the App Store.`
          : ` The App Store rates them ${rx} and ${ry}.`
        : '';
    const from = x?.pricing.from_cents ? formatPrice(x.pricing.from_cents) : null;
    const costs = !x
      ? ''
      : hasFreePlan(x.pricing)
        ? ` ${a.app.short_name} has a free plan${from ? `, then costs from ${from} a month` : ''}.`
        : from
          ? ` ${a.app.short_name} starts at ${from} a month.`
          : '';
    const pair = pairs.find((p) =>
      [p.a.slug, p.b.slug].every((s) => s === a.app.slug || s === b.app.slug),
    );
    out.push({
      q: `Which reviews app is best for ${store}?`,
      a: `${a.stores === b.stores ? `${names} are level, on ${a.stores} stores each` : `${a.app.short_name} is the most used, on ${pluralize(a.stores, 'store')}, then ${b.app.short_name} on ${b.stores}`}.${ratings}${costs}`,
      ...(pair
        ? { href: pair.href, linkLabel: 'Compare the two' }
        : { href: reviews.category.href, linkLabel: 'Compare all reviews apps' }),
    });
  }
  // The job that divides trades most: worth it here, or not.
  const sub = data.jobs.find((j) => j.category.slug === 'subscriptions');
  const share = sub?.share ?? 0;
  if (sub?.apps[0])
    out.push({
      q: `Does ${store} need a subscription app?`,
      a:
        share >= 0.25
          ? `${share >= 0.5 ? 'More than half have one' : 'Many have one'}: ${sub.stores} of the ${of} we checked, mostly ${sub.apps[0].app.short_name}. Across all our stores it is ${pct(sub.overall_share)}.`
          : share >= sub.overall_share
            ? `Some do: ${sub.stores} of the ${of} we checked run one, about ${pct(share)}. It pays when customers run out of what you sell.`
            : `Usually not. Only ${sub.stores} of the ${of} we checked ${sub.stores === 1 ? 'runs' : 'run'} one, against ${pct(sub.overall_share)} across all our stores.`,
    });
  return out;
}

export { appPrice };
