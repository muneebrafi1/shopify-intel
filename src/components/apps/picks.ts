/**
 * Answers worked out from the App Store facts and our own count: which app leads a job, which is best
 * rated, cheapest or free, and how two apps differ. Pure functions with fixed minimums, so the
 * pages never call an app "best" on three reviews. Tested in tests/unit/app-picks.test.ts.
 */
import { PRICE_UNKNOWN, planLimit } from '../../lib/listing.ts';
import type { AppListItem, AppPlan, AppPricing } from '../../server/api/v1/types.ts';

/** What an app needs before it can win on rating, free plan or price (use needs no minimum). */
export const MIN_REVIEWS = 50;
export const MIN_STORES = 5;
/** The best rated and the free pick have at least this rating, or there is none. */
export const MIN_PICK_RATING = 4;
/** Where a job has well rated apps on this many stores, those two picks come from them. */
export const WELL_USED = 20;
/** A newer app was listed on the App Store in the last three calendar years. */
const NEWER_YEARS = 3;
const WELL_RATED = 4.5;

const money = (cents: number) =>
  `$${(cents / 100).toLocaleString('en-US', {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;

/** A free plan a live store can stay on ("Free to install" listings and trials are not one). */
export const hasFreePlan = (p: AppPricing) => p.free_plan === true && !p.free_to_install;
const paidFrom = (p: AppPricing) =>
  typeof p.from_cents === 'number' && p.from_cents > 0 ? p.from_cents : null;
/** True when the listing told us anything about the price. */
export const priceKnown = (p: AppPricing) => paidFrom(p) !== null || p.free_plan === true;

export interface PriceAnswer {
  /** The short answer: "Free plan", "$149 a month", "Free to install". */
  main: string;
  /** What to know next: "then from $15 a month". */
  sub: string | null;
}

/** What an app costs, as an answer and a follow-up. Null when the listing says nothing. */
export function priceAnswer(p: AppPricing): PriceAnswer | null {
  const paid = paidFrom(p);
  const trial = p.trial_days ? `${p.trial_days}-day free trial` : null;
  if (hasFreePlan(p))
    return paid
      ? { main: 'Free plan', sub: `paid plans from ${money(paid)} a month` }
      : { main: 'Free', sub: 'no paid plan listed' };
  if (paid) return { main: `From ${money(paid)} a month`, sub: trial ?? 'no free plan listed' };
  if (p.free_plan) return { main: 'Free to install', sub: 'extra charges may apply' };
  return null;
}

/** One line for rows: "Free, then $15/mo", "From $149/mo", "Free to install". */
export function priceShort(p: AppPricing): string {
  const paid = paidFrom(p);
  if (hasFreePlan(p)) return paid ? `Free, then ${money(paid)}/mo` : 'Free';
  if (paid) return `From ${money(paid)}/mo`;
  return p.free_plan ? 'Free to install' : PRICE_UNKNOWN;
}

export type PickKey = 'used' | 'rated' | 'free' | 'cheapest' | 'newer';
export interface Pick {
  key: PickKey;
  app: AppListItem;
  /** The second in line for the same question. */
  next: AppListItem | null;
}

const rated = (a: AppListItem, min: number) =>
  typeof a.rating === 'number' && a.rating > 0 && (a.reviews ?? 0) >= min;

/** The year an app came to the App Store, when that is recent compared with our own count. */
export function newerSince(a: AppListItem): number | null {
  const listed = Number(a.launched_on?.slice(0, 4));
  const counted = Number(a.usage.as_of.slice(0, 4));
  return listed && counted && listed >= counted - NEWER_YEARS ? listed : null;
}

/** The questions a buyer asks first, answered from the apps of one job. */
export function pickAnswers(apps: readonly AppListItem[]): Pick[] {
  type Order = (a: AppListItem, b: AppListItem) => number;
  const byUse: Order = (a, b) => b.usage.stores - a.usage.stores || a.slug.localeCompare(b.slug);
  const proven = (a: AppListItem) =>
    Number(a.usage.stores >= WELL_USED && (a.rating ?? 0) >= WELL_RATED);
  const provenFirst: Order = (a, b) => proven(b) - proven(a);
  const top = (key: PickKey, list: AppListItem[], by: Order): Pick[] => {
    const [app, next] = [...list].sort((a, b) => by(a, b) || byUse(a, b));
    return app ? [{ key, app, next: next ?? null }] : [];
  };
  const solid = apps.filter((a) => (a.reviews ?? 0) >= MIN_REVIEWS && a.usage.stores >= MIN_STORES);
  const good = solid.filter((a) => (a.rating ?? 0) >= MIN_PICK_RATING);
  const used = top(
    'used',
    apps.filter((a) => a.usage.stores > 0),
    () => 0,
  );
  return [
    ...used,
    ...top(
      'rated',
      good,
      (a, b) => provenFirst(a, b) || b.rating! - a.rating! || b.reviews! - a.reviews!,
    ),
    ...top(
      'free',
      good.filter((a) => hasFreePlan(a.pricing)),
      (a, b) => provenFirst(a, b) || b.rating! - a.rating!,
    ),
    ...top(
      'cheapest',
      solid.filter((a) => paidFrom(a.pricing) !== null),
      (a, b) => paidFrom(a.pricing)! - paidFrom(b.pricing)!,
    ),
    ...top(
      'newer',
      solid.filter((a) => newerSince(a) && a.rating! >= WELL_RATED && a.slug !== used[0]?.app.slug),
      () => 0,
    ),
  ];
}

export interface BoardPick {
  app: AppListItem;
  /** Why it is on the board: "Most used", "Free pick, rated 5.0". */
  why: string;
}
const RUNNER_UP = ['Second most used', 'Third most used'];
/** Three apps that say most about a job: the leader, the free pick, a newer one or the runner-up. */
export function boardPicks(apps: readonly AppListItem[], max = 3): BoardPick[] {
  const by = new Map(pickAnswers(apps).map((p) => [p.key, p]));
  const leader = by.get('used')?.app;
  if (!leader) return [];
  const free = by.get('free')?.app;
  const newer = by.get('newer')?.app;
  const out: BoardPick[] = [
    { app: leader, why: free?.slug === leader.slug ? 'Most used, and the free pick' : 'Most used' },
  ];
  const add = (app: AppListItem | undefined, why: string) => {
    if (app && out.length < max && !out.some((o) => o.app.slug === app.slug))
      out.push({ app, why });
  };
  if (free) add(free, `Free pick, rated ${free.rating!.toFixed(1)}`);
  if (newer) add(newer, `New since ${newerSince(newer)}`);
  const rest = apps
    .filter((a) => a.usage.stores > 0)
    .sort((a, b) => b.usage.stores - a.usage.stores || a.slug.localeCompare(b.slug));
  for (const a of rest) add(a, RUNNER_UP[(a.category_rank ?? 0) - 2] ?? 'Also used');
  return out;
}

/** How `alt` differs from `app` in one line: price first, then rating or use. */
export function difference(app: AppListItem, alt: AppListItem): string {
  const parts: string[] = [];
  const [a, b] = [paidFrom(app.pricing), paidFrom(alt.pricing)];
  const [freeA, freeB] = [hasFreePlan(app.pricing), hasFreePlan(alt.pricing)];
  if (freeB && !freeA && priceKnown(app.pricing))
    parts.push(b ? `Has a free plan, then costs ${money(b)} a month` : 'Free, with no paid plan');
  else if (b && a && b < a) parts.push(`Paid plans start lower, at ${money(b)} a month`);
  else if (b && !freeB && freeA) parts.push(`No free plan: starts at ${money(b)} a month`);
  else if (b && a && b > a) parts.push(`Paid plans start higher, at ${money(b)} a month`);
  else if (b && a) parts.push(`Starts at the same price, ${money(b)} a month`);
  else if (alt.pricing.free_to_install && !b && !app.pricing.free_to_install)
    parts.push('Free to install, with no other price listed');
  else if (b && !a && priceKnown(app.pricing)) parts.push(`Paid plans from ${money(b)} a month`);
  else if (!priceKnown(app.pricing) && priceKnown(alt.pricing)) {
    const p = priceShort(alt.pricing);
    parts.push(`Shows its price: ${p.charAt(0).toLowerCase()}${p.slice(1)}`);
  }

  if (rated(app, 20) && rated(alt, 20) && Math.abs(alt.rating! - app.rating!) >= 0.2)
    parts.push(
      `${alt.rating! > app.rating! ? 'Rated higher' : 'Rated lower'}, ${alt.rating!.toFixed(1)} against ${app.rating!.toFixed(1)}`,
    );
  else if (!app.rating && rated(alt, 20))
    parts.push(
      `Rated ${alt.rating!.toFixed(1)} from ${alt.reviews!.toLocaleString('en-US')} App Store reviews`,
    );
  else if (alt.usage.stores > app.usage.stores)
    parts.push(`On more of the stores we checked, ${alt.usage.stores} against ${app.usage.stores}`);
  else if (alt.built_for_shopify === true && app.built_for_shopify === false)
    parts.push('Has the Built for Shopify badge');
  else if (parts.length === 0 && alt.usage.stores > 0)
    parts.push(`On ${alt.usage.stores} of the stores we checked, against ${app.usage.stores}`);
  if (parts.length === 0) return alt.tagline ?? '';
  return `${parts.slice(0, 2).join('. ')}.`;
}

/**
 * The line of a free plan that says how far it goes: a cap first ("Up to 250 active profiles"),
 * then something unlimited, else its first line. All-caps lines are set in sentence case.
 */
export function freePlanLine(features: readonly string[]): string | null {
  const list = features.map((f) => (/[a-z]/.test(f) ? f : f.charAt(0) + f.slice(1).toLowerCase()));
  return planLimit(list) ?? list[0] ?? null;
}

/** Plans in price order (free first). Unpriced plans go last. */
export const orderedPlans = (plans: readonly AppPlan[]): AppPlan[] =>
  [...plans].sort((a, b) => (a.price_cents ?? Infinity) - (b.price_cents ?? Infinity));
