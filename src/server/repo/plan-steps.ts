/**
 * The monthly prices of an app a live store can really choose, from the plans on its App Store
 * listing: the free plan if there is one, then the paid plans, cheapest first. $0 plans that are
 * only for development stores, drafts or trials are left out, and so is "Free to install" without
 * a free plan behind it, because charges then come from outside the listing.
 */
import { planFeatures } from '../../lib/listing.ts';

export interface PlanStep {
  /** The plan's name on the listing; capitals set in sentence case. */
  name: string;
  /** Per month; 0 = free. */
  cents: number;
  /** The line of the plan that caps it: "Up to 250 active profiles". */
  limit: string | null;
}
interface ListedPlan {
  name: string;
  price_label: string;
  price_cents: number | null;
  period: string | null;
  trial_days: number | null;
  features: string[];
}

const NOT_FOR_LIVE = /\b(dev|develop\w*|draft|partner|trials?|testing)\b/i;
const COUNTED =
  /\b(orders?|profiles?|contacts?|subscribers?|people|emails?|tickets?|visitors?|visits?|sessions?|views?|submissions?|notifications?|alerts?|actions?|search(es)?|products?|returns?|redirect\w*|responses?|impressions?|conversations?|pages?|members?|customers?|revenue)\b/i;
const CAPS = /\bup ?to\b|\bfirst\b|\blifetime\b|\bincluded?\b|\/ ?mo|\bper month\b|\bmonthly\b/i;
/** Lines with a number that is no ceiling on use: "Up to 500 customer support agents". */
const NO_CAP =
  /[%<]|24\/7|\b(day|seats?|agents?|variants?|rules?|team member|marketing automation)\b/i;

/** Capitals are set in sentence case: "FREE FOREVER", but "SMS". */
const tidy = (s: string) => {
  const text = s.replace(/\s+/g, ' ').trim();
  if (/[a-z]/.test(text)) return text;
  return (text.charAt(0) + text.slice(1).toLowerCase()).replace(
    /\b(sms|seo|ai|pos|b2b|api)\b/gi,
    (w) => w.toUpperCase(),
  );
};
/** "100,000 Impressions/Month" → "100,000 impressions a month". */
const plain = (s: string) =>
  s
    .replace(/\s*\/\s*mo(nth)?\b\.?/i, ' a month')
    .replace(/(?<=\s)[A-Z][a-z]+/g, (w) => w.toLowerCase())
    .replace(/\bupto\b/i, (w) => `${w.slice(0, 2)} to`);

export function planLimitLine(features: readonly string[]): string | null {
  const line = features.find(
    (f) => /\d/.test(f) && f.length <= 60 && COUNTED.test(f) && CAPS.test(f) && !NO_CAP.test(f),
  );
  return line ? plain(tidy(line)) : null;
}

const isFree = (p: ListedPlan, hasPaid: boolean) => {
  if (p.price_cents !== 0 || p.trial_days || NOT_FOR_LIVE.test(p.name)) return false;
  if (/^free to install$/i.test(p.name) && !hasPaid) return false;
  if (p.price_label === 'Free' || p.price_label === '$0') return true;
  return hasPaid && /free/i.test(p.name) && p.features.length > 1;
};

export function planSteps(plansJson: string | null, fromCents: number | null): PlanStep[] {
  const plans = plansJson ? (JSON.parse(plansJson) as ListedPlan[]) : [];
  const step = (p: ListedPlan): PlanStep => ({
    name: tidy(p.name),
    cents: p.price_cents!,
    limit: planLimitLine(planFeatures(p.features, p)),
  });
  const paid = plans
    .filter((p) => p.price_cents !== null && p.price_cents > 0 && p.period === 'month')
    .sort((a, b) => a.price_cents! - b.price_cents!)
    .filter((p, i, all) => i === 0 || p.price_cents !== all[i - 1]!.price_cents)
    .map(step);
  // No plan is priced by the month, but the listing has a lowest price: keep that one figure.
  if (paid.length === 0 && fromCents)
    paid.push({ name: 'Paid plan', cents: fromCents, limit: null });
  const free = plans.find((p) => isFree(p, paid.length > 0));
  return free ? [step(free), ...paid] : paid;
}
