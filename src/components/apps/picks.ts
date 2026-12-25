/**
 * Answers worked out from the App Store facts and our scan: which app leads a job, which is best
 * rated, cheapest or free, and how two apps differ. Pure functions with fixed minimums, so the
 * pages never call an app "best" on three reviews. Tested in tests/unit/app-picks.test.ts.
 */
import type { AppListItem, AppPlan, AppPricing } from '../../server/api/v1/types.ts';

/** What an app needs before it can win on rating, free plan or price (use needs no minimum). */
export const MIN_REVIEWS = 50;
export const MIN_STORES = 5;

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

/** One line for rows: "Free plan, then $15/mo", "$149/mo", "Free to install". */
export function priceShort(p: AppPricing): string | null {
  const paid = paidFrom(p);
  if (hasFreePlan(p)) return paid ? `Free plan, then ${money(paid)}/mo` : 'Free';
  if (paid) return `From ${money(paid)}/mo`;
  return p.free_plan ? 'Free to install' : null;
}

export type PickKey = 'used' | 'rated' | 'cheapest' | 'free';
export interface Pick {
  key: PickKey;
  app: AppListItem;
  /** The second in line for the same question. */
  next: AppListItem | null;
}

const rated = (a: AppListItem, min: number) =>
  typeof a.rating === 'number' && a.rating > 0 && (a.reviews ?? 0) >= min;

/** The four questions a buyer asks first, answered from the apps of one job. */
export function pickAnswers(apps: readonly AppListItem[]): Pick[] {
  const top = (
    key: PickKey,
    list: AppListItem[],
    by: (a: AppListItem, b: AppListItem) => number,
  ): Pick[] => {
    const [app, next] = [...list].sort(
      (a, b) => by(a, b) || b.usage.stores - a.usage.stores || a.slug.localeCompare(b.slug),
    );
    return app ? [{ key, app, next: next ?? null }] : [];
  };
  const solid = apps.filter((a) => (a.reviews ?? 0) >= MIN_REVIEWS && a.usage.stores >= MIN_STORES);
  return [
    ...top(
      'used',
      apps.filter((a) => a.usage.stores > 0),
      () => 0,
    ),
    ...top(
      'rated',
      solid.filter((a) => rated(a, MIN_REVIEWS)),
      (a, b) => b.rating! - a.rating! || b.reviews! - a.reviews!,
    ),
    ...top(
      'free',
      solid.filter((a) => hasFreePlan(a.pricing)),
      () => 0,
    ),
    ...top(
      'cheapest',
      solid.filter((a) => paidFrom(a.pricing) !== null),
      (a, b) => paidFrom(a.pricing)! - paidFrom(b.pricing)!,
    ),
  ];
}

/** Picks grouped by the app that won them, so one app that leads everywhere is named once. */
export function groupPicks(picks: readonly Pick[]): { app: AppListItem; picks: Pick[] }[] {
  const out = new Map<string, { app: AppListItem; picks: Pick[] }>();
  for (const p of picks) {
    const g = out.get(p.app.slug) ?? { app: p.app, picks: [] };
    g.picks.push(p);
    out.set(p.app.slug, g);
  }
  return [...out.values()];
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
    parts.push('Free to install, with no prices listed');
  else if (b && !a && priceKnown(app.pricing)) parts.push(`Paid plans from ${money(b)} a month`);
  else if (!priceKnown(app.pricing) && priceKnown(alt.pricing)) {
    const p = priceShort(alt.pricing)!;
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
    parts.push(`On more of the stores we scanned, ${alt.usage.stores} against ${app.usage.stores}`);
  else if (alt.built_for_shopify === true && app.built_for_shopify === false)
    parts.push('Has the Built for Shopify badge');
  else if (parts.length === 0 && alt.usage.stores > 0)
    parts.push(`On ${alt.usage.stores} of the stores we scanned, against ${app.usage.stores}`);
  if (parts.length === 0) return alt.tagline ?? '';
  return `${parts.slice(0, 2).join('. ')}.`;
}

/** Listing text sometimes carries stray markup or billing small print; keep the real features. */
export const cleanFeatures = (features: readonly string[]) =>
  features
    .map((f) => f.replace(/<[^>]*>?/g, '').trim())
    .filter((f) => f && !/^all charges are billed/i.test(f));

/**
 * The line of a free plan that says how far it goes: a cap first ("Up to 250 active profiles"),
 * then something unlimited, else its first line. All-caps lines are set in sentence case.
 */
export function freePlanLine(features: readonly string[]): string | null {
  const list = cleanFeatures(features).map((f) => {
    const plain = f.replace(/\*/g, '').trim();
    return /[a-z]/.test(plain) ? plain : plain.charAt(0) + plain.slice(1).toLowerCase();
  });
  const cap =
    /\b(up ?to|only|max(imum)?|limited to)\b|\d[\d,]*\s*(free\s)?(monthly\s)?(orders?|emails?|contacts?|responses|submissions|notifications?)\b|(\/|per|a)\s?mo(nth)?\b|\blifetime\b/i;
  return (
    list.find((f) => cap.test(f)) ?? list.find((f) => /\bunlimited\b/i.test(f)) ?? list[0] ?? null
  );
}

/** Plans in price order (free first), with clean features. Unpriced plans go last. */
export const orderedPlans = (plans: readonly AppPlan[]): AppPlan[] =>
  plans
    .map((p) => ({ ...p, features: cleanFeatures(p.features) }))
    .sort((a, b) => (a.price_cents ?? Infinity) - (b.price_cents ?? Infinity));
