/**
 * "Is this app right for you?": reasons to install it and reasons to think twice, worked out from
 * its listing, the other apps for the same job and our own count. Every point carries its number;
 * a side without one stays empty. Pure functions, tested in tests/unit/app-fit.test.ts.
 */
import { formatCount, formatPrice } from '../../lib/format.ts';
import type {
  AppCategoryDetail,
  AppFacts,
  AppListItem,
  AppUsage,
} from '../../server/api/v1/types.ts';
import { industryWord, joinOr } from '../compare/words.ts';
import { pctShort } from './helpers.ts';
import type { Job } from './jobs.ts';
import { MIN_REVIEWS, freePlanLine, hasFreePlan, priceKnown } from './picks.ts';

export interface FitPoint {
  key: string;
  /** Ends the sentence "A good fit if…" or "Think twice if…". */
  when: string;
  why: string;
}
export interface Fit {
  yes: FitPoint[];
  but: FitPoint[];
}

const n = formatCount;
const monthly = (cents: number) => `${formatPrice(cents)} a month`;
export const median = (values: readonly number[]): number | null => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};
/** "an electronics or sports store" */
export const aStore = (industries: readonly { slug: string; name: string }[]) => {
  const words = industries.map((i) => industryWord(i.slug, i.name));
  return `${/^[aeiou]/.test(words[0] ?? '') ? 'an' : 'a'} ${joinOr(words)} store`;
};
const paid = (a: Pick<AppListItem, 'pricing'>) =>
  a.pricing.from_cents && a.pricing.from_cents > 0 ? a.pricing.from_cents : null;
/** Enough apps with a price or a rating to speak of what is usual for the job. */
const ENOUGH_PEERS = 5;

/** What is usual among all apps for one job: the middle price and rating, and how many are free. */
export function usual(peers: readonly AppListItem[]) {
  const prices = peers.flatMap((a) => paid(a) ?? []);
  const ratings = peers
    .filter((a) => (a.reviews ?? 0) >= MIN_REVIEWS)
    .flatMap((a) => a.rating ?? []);
  const priced = peers.filter((a) => priceKnown(a.pricing));
  return {
    price: prices.length >= ENOUGH_PEERS ? median(prices) : null,
    prices: prices.length,
    rating: ratings.length >= ENOUGH_PEERS ? median(ratings) : null,
    free: priced.filter((a) => hasFreePlan(a.pricing)).length,
    priced: priced.length,
  };
}

/** Industries that run the app clearly more often than all stores do, strongest first. */
export function strongIn(usage: AppUsage | null, max = 2): AppUsage['industries'] {
  if (!usage || usage.stores < 12) return [];
  return usage.industries
    .filter((i) => i.sample >= 30 && i.stores >= 5 && i.share >= usage.share * 1.4)
    .slice(0, max);
}

export function appFit(
  app: AppFacts,
  job: Job,
  peers: readonly AppListItem[],
  usage: AppUsage | null,
  category: AppCategoryDetail | null,
): Fit {
  const yes: FitPoint[] = [];
  const but: FitPoint[] = [];
  const norm = usual(peers);
  const from = paid(app);
  const free = hasFreePlan(app.pricing);
  const reviews = app.reviews ?? 0;
  const rating = app.rating ?? 0;
  const stores = app.usage.stores;
  const scanned = app.usage.denominator;

  // ---- Price ----
  if (free) {
    const plan = app.plans.find((p) => p.price_cents === 0);
    const line = plan && freePlanLine(plan.features);
    yes.push({
      key: 'free',
      when: from ? 'you want to start free' : 'you want no monthly fee',
      why: line
        ? `The free plan covers “${line}”.${from ? ` Paid plans start at ${monthly(from)}.` : ' No paid plan is listed.'}`
        : from
          ? `It has a free plan, then costs from ${monthly(from)}.`
          : 'Its listing shows a free plan and no paid one. Ask about fees outside the listing.',
    });
  }
  if (from && norm.price && from <= norm.price * 0.6)
    yes.push({
      key: 'cheap',
      when: 'price matters',
      why: `Paid plans start at ${monthly(from)}. For ${job.plural} the middle is ${formatPrice(Math.round(norm.price))}.`,
    });
  if (!priceKnown(app.pricing) || (app.pricing.free_to_install && !from))
    but.push({
      key: 'no-price',
      when: 'you want to know the price first',
      why: app.pricing.free_to_install
        ? 'The listing only says “Free to install”. Charges can come outside it, so ask for the full price.'
        : `We found no price for it.${norm.priced >= ENOUGH_PEERS ? ` ${n(norm.priced)} ${job.plural} do list one.` : ''}`,
    });
  else if (!free && norm.priced >= ENOUGH_PEERS && norm.free >= norm.priced * 0.5)
    but.push({
      key: 'no-free',
      when: 'you need a free plan',
      why: `It has none${from ? ` and starts at ${monthly(from)}` : ''}. ${n(norm.free)} of the ${n(norm.priced)} ${job.plural} with a listed price have one.`,
    });
  if (from && norm.price && from >= norm.price * 1.8)
    but.push({
      key: 'dear',
      when: 'you are on a small budget',
      why: `Paid plans start at ${monthly(from)}. For ${job.plural} the middle is ${formatPrice(Math.round(norm.price))}.`,
    });

  // ---- Rating ----
  const most =
    peers.length >= ENOUGH_PEERS &&
    peers.every((p) => p.slug === app.slug || (p.reviews ?? 0) < reviews);
  if (rating >= 4.7 && reviews >= 200)
    yes.push({
      key: 'rated',
      when: 'you go by what other merchants say',
      why: `${rating.toFixed(1)} from ${n(reviews)} App Store reviews${most ? `, more than any other of the ${job.plural} we track` : ''}.`,
    });
  if (rating > 0 && reviews >= 20 && norm.rating && rating <= norm.rating - 0.3)
    but.push({
      key: 'low-rating',
      when: 'ratings decide it for you',
      why: `Merchants give it ${rating.toFixed(1)} from ${n(reviews)} reviews. The middle for ${job.plural} is ${norm.rating.toFixed(1)}.`,
    });
  else if (app.app_store_url && reviews > 0 && reviews < 20)
    but.push({
      key: 'few-reviews',
      when: 'you want feedback to read first',
      why: `It has only ${n(reviews)} App Store ${reviews === 1 ? 'review' : 'reviews'}.`,
    });
  else if (!rating)
    but.push({
      key: 'no-rating',
      when: 'you want feedback to read first',
      why: app.app_store_url
        ? 'We found no rating on its App Store page.'
        : 'We know no App Store page for it, so there are no merchant reviews to read.',
    });

  // ---- Who runs it ----
  const strong = strongIn(usage);
  if (strong.length && usage)
    yes.push({
      key: 'industry',
      when: `you run ${aStore(strong.map((i) => i.industry))}`,
      why: `${strong.map((i) => pctShort(i.share)).join(' and ')} of those stores run it, against ${pctShort(usage.share)} of all ${n(usage.sample)} we checked.`,
    });
  if (app.category_rank === 1 && peers.length >= ENOUGH_PEERS && stores >= 15)
    yes.push({
      key: 'leader',
      when: 'you want the common choice',
      why: `It is the most used of the ${n(peers.length)} ${job.plural} we track${category ? `: ${n(stores)} of the ${n(category.stores)} stores with one run it` : ''}.`,
    });
  // Where another app clearly leads, in an industry big enough to say so.
  const elsewhere = (category?.industries ?? [])
    .filter((i) => i.sample >= 40 && i.stores >= 12)
    .flatMap((i) => {
      const top = i.apps[0];
      const mine = usage?.industries.find((u) => u.industry.slug === i.industry.slug)?.stores ?? 0;
      return top && top.app.slug !== app.slug && top.stores >= Math.max(8, mine * 2)
        ? [{ i, top, mine }]
        : [];
    })
    .sort((a, b) => b.top.stores / b.i.sample - a.top.stores / a.i.sample);
  const away = elsewhere[0];
  if (away && stores >= 15)
    but.push({
      key: 'other-industry',
      when: `you run ${aStore([away.i.industry])}`,
      why: `There ${away.top.app.short_name} leads, on ${n(away.top.stores)} of ${n(away.i.sample)} stores. ${away.mine ? `${n(away.mine)} run ${app.short_name}` : `None runs ${app.short_name}`}.`,
    });
  if (stores > 0 && stores < 5)
    but.push({
      key: 'rare',
      when: 'you want to copy well-known stores',
      why: `We found it on only ${n(stores)} of the ${n(scanned)} we checked.`,
    });
  if (app.built_for_shopify === true && yes.length < 3)
    yes.push({
      key: 'badge',
      when: 'you want Shopify’s own quality badge',
      why: 'It is marked Built for Shopify on the App Store.',
    });
  return { yes: yes.slice(0, 3), but: but.slice(0, 3) };
}
