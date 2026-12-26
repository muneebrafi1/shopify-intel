/**
 * Pairs on the index and in "related": the question someone would ask, and the one or two facts
 * that answer most of it. Built from list items, so it works for every curated pair at once.
 */
import type { AppListItem, ComparisonLink, ThemeListItem } from '~/server/api/v1/types';
import { formatCount, formatPrice } from '~/lib/format';
import type { PriceModel } from '~/lib/listing';
import {
  appReasons,
  listFactSet,
  themeListFactSet,
  themeReasons,
  type Reason,
  type ReasonKey,
} from './verdict';
import { joinAnd } from './words';

export interface PairCopy {
  question: string;
  line: string;
}

/** The price model as far as a list item tells: it has no plan names. */
export function listModel(app: AppListItem): PriceModel {
  const { free_plan, from_cents, free_to_install } = app.pricing;
  const paid = !!from_cents && from_cents > 0;
  if (free_plan) return paid ? 'freemium' : free_to_install ? 'install' : 'free';
  return paid ? 'paid' : 'unknown';
}

const SHORT: Partial<Record<ReasonKey, string>> = {
  rating: 'rated higher',
  reviews: 'reviewed far more',
  use: 'on more stores',
  badge: 'Built for Shopify',
};
const claims = (reasons: readonly Reason[]) =>
  reasons.flatMap((r) =>
    r.key === 'price'
      ? [
          r.want.includes('nothing')
            ? 'free'
            : r.want.includes('free plan')
              ? 'free to start'
              : 'cheaper',
        ]
      : (SHORT[r.key] ?? []),
  );

function claimLine(a: string, b: string, ra: Reason[], rb: Reason[], same: string): string {
  const [ca, cb] = [claims(ra).slice(0, 2), claims(rb).slice(0, 2)];
  if (ca.length && cb.length) return `${a} is ${joinAnd(ca)}, ${b} is ${joinAnd(cb)}.`;
  if (ca.length) return `${a} is ${joinAnd(ca)}.${same}`;
  if (cb.length) return `${b} is ${joinAnd(cb)}.${same}`;
  if (same) return same.trim();
  const only = ([k, words]: readonly [ReasonKey, string]) =>
    ra.some((r) => r.key === k)
      ? [`Only ${a} ${words}.`]
      : rb.some((r) => r.key === k)
        ? [`Only ${b} ${words}.`]
        : [];
  const lone = [
    ['rated', 'has an App Store rating to go by'] as const,
    ['known-price', 'lists its price'] as const,
  ].flatMap(only);
  return lone[0] ?? 'Little separates them on price, rating or use.';
}

export function appPair(a: AppListItem, b: AppListItem, link: ComparisonLink): PairCopy {
  const x = listFactSet(a, listModel(a), null, []);
  const y = listFactSet(b, listModel(b), null, []);
  const shared = link.shared_stores ?? 0;
  const [small, big] = x.stores <= y.stores ? [x, y] : [y, x];
  if (small.stores >= 10 && shared / small.stores >= 0.4)
    return {
      question: `Do you need ${small.name} if you have ${big.name}?`,
      line: `${formatCount(shared)} of the ${formatCount(small.stores)} stores on ${small.name} run both.`,
    };
  const free =
    x.model === 'free' && y.model === 'paid'
      ? x
      : y.model === 'free' && x.model === 'paid'
        ? y
        : null;
  const paid = free === x ? y : x;
  const same =
    x.fromCents && x.fromCents === y.fromCents
      ? ` Both start at ${formatPrice(x.fromCents)} a month.`
      : '';
  return {
    question: free
      ? `Is ${paid.name} worth paying for over free ${free.name}?`
      : `${x.name} or ${y.name}?`,
    line: claimLine(x.name, y.name, appReasons(x, y), appReasons(y, x), same),
  };
}

export function themePair(a: ThemeListItem, b: ThemeListItem): PairCopy {
  const x = themeListFactSet(a, []);
  const y = themeListFactSet(b, []);
  const free =
    x.priceCents === 0 && y.priceCents ? x : y.priceCents === 0 && x.priceCents ? y : null;
  const paid = free === x ? y : x;
  const reviews =
    x.positivePct !== null && y.positivePct !== null
      ? x.positivePct === y.positivePct
        ? `${x.positivePct}% of the reviews of each are positive.`
        : `${x.positivePct}% and ${y.positivePct}% positive reviews.`
      : '';
  if (free && paid.priceCents)
    return {
      question: `Is ${paid.name} worth ${formatPrice(paid.priceCents)} over free ${free.name}?`,
      line:
        paid.positivePct !== null && free.positivePct !== null
          ? `${paid.positivePct}% of its Theme Store reviews are positive, ${free.positivePct}% for ${free.name}.`
          : `${paid.name} is on ${formatCount(paid.stores)} stores we checked, ${free.name} on ${formatCount(free.stores)}.`,
    };
  const price =
    x.priceCents !== null && x.priceCents === y.priceCents
      ? x.priceCents === 0
        ? 'Both free'
        : `Both ${formatPrice(x.priceCents)}`
      : [x.priceCents, y.priceCents].every((c) => c !== null)
        ? `${formatPrice(x.priceCents!)} and ${formatPrice(y.priceCents!)}`
        : '';
  const maker = x.vendor && x.vendor === y.vendor ? `, both by ${x.vendor}` : '';
  return {
    question: `${x.name} or ${y.name}?`,
    line:
      [price && `${price}${maker}.`, reviews].filter(Boolean).join(' ') ||
      claimLine(x.name, y.name, themeReasons(x, y), themeReasons(y, x), ''),
  };
}

/** Short names of a pair, from the link's title ("Judge.me vs Yotpo Reviews"). */
export const pairNames = (link: ComparisonLink): [string, string] => {
  const [a = link.a.name, b = link.b.name] = link.title.split(' vs ');
  return [a, b];
};
