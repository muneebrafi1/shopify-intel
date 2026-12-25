/** Plain-language labels and sentences for the home page, all worked out from API data. */
import type { AppListItem, InsightApp, InsightJob, Insights } from '~/server/api/v1/types';
import { formatCount, formatPrice } from '~/lib/format';

interface Job {
  /** Row label. */
  name: string;
  /** Label on a swing tag. */
  tag: string;
  /** "56% of beauty stores run …" */
  run: string;
}

const JOBS: Record<string, Job> = {
  'email-and-sms': { name: 'Email and SMS', tag: 'Email', run: 'an email or SMS app' },
  reviews: { name: 'Reviews', tag: 'Reviews', run: 'a reviews app' },
  'loyalty-and-rewards': { name: 'Loyalty', tag: 'Loyalty', run: 'a loyalty app' },
  'upsell-and-bundles': { name: 'Upsells', tag: 'Upsells', run: 'an upsell or bundle app' },
  'chat-and-support': { name: 'Customer support', tag: 'Support', run: 'a chat or support app' },
  subscriptions: { name: 'Subscriptions', tag: 'Subscriptions', run: 'a subscription app' },
  'shipping-and-returns': { name: 'Returns', tag: 'Returns', run: 'a shipping or returns app' },
  'wishlist-and-back-in-stock': {
    name: 'Wishlists and restock alerts',
    tag: 'Wishlist',
    run: 'a wishlist or restock app',
  },
  'currency-and-translation': {
    name: 'Currency and translation',
    tag: 'Currency',
    run: 'a currency or translation app',
  },
  'video-and-ugc': { name: 'Video and customer photos', tag: 'Video', run: 'a video or photo app' },
  'search-and-merchandising': { name: 'Search', tag: 'Search', run: 'a search app' },
  'affiliate-and-referral': {
    name: 'Affiliates and referrals',
    tag: 'Affiliates',
    run: 'an affiliate or referral app',
  },
  'page-builders-and-sections': {
    name: 'Page building',
    tag: 'Page builder',
    run: 'a page builder',
  },
  'product-options-and-sizing': {
    name: 'Options and size charts',
    tag: 'Options',
    run: 'a product options app',
  },
  'payments-and-bnpl': {
    name: 'Pay later',
    tag: 'Pay later',
    run: 'a pay-later app',
  },
  'testing-and-personalization': {
    name: 'A/B testing',
    tag: 'Testing',
    run: 'a testing or personalisation app',
  },
  'ads-and-channels': { name: 'Ads and channels', tag: 'Ads', run: 'an ads or sales channel app' },
  'cart-and-checkout': { name: 'Cart and checkout', tag: 'Cart', run: 'a cart app' },
  'popups-and-social-proof': { name: 'Popups', tag: 'Popups', run: 'a popup app' },
  'store-design': { name: 'Store design', tag: 'Design', run: 'a store design app' },
};

/** Jobs that say little about how a store sells: left out of tags and "unusual" picks. */
const QUIET = new Set(['privacy-and-security', 'analytics', 'seo-and-speed']);

/** The jobs nearly every store owner has to decide on, in the order they are shown. */
export const MAIN_JOBS = [
  'email-and-sms',
  'reviews',
  'loyalty-and-rewards',
  'upsell-and-bundles',
  'chat-and-support',
  'subscriptions',
];

const jobSlug = (c: { slug: string } | null) => c?.slug ?? '';
export const jobName = (slug: string, fallback = '') => JOBS[slug]?.name ?? fallback;

/** App names carry their listing's description ("Stamped Product Reviews & UGC"): keep the brand. */
const DESCRIPTOR =
  /\s+(?:(?:Product|Web|Website|AI|Shoppable|Collection|Landing|Free)\s+)*(?:Reviews?|Ratings?|Loyalty|Wishlist|Subscriptions?|Returns|GDPR|Accessibility|Affiliates?|Creator|SMS|Upsell|Post Purchase|On.Site|pay.over|Helpdesk|Worry.Free|Page Builder|Landing Page|Video|Sort|Size Chart)\b.*$|,\s.*$|\s*℠.*$|\s+& Preorder.*$/i;
export const brandName = (name: string) => {
  const short = name.replace(DESCRIPTOR, '').trim();
  return short.length > 1 ? short : name;
};

/** Tags for a capture: one app per job, the jobs a store owner recognises first. */
const TAG_ORDER = [
  'reviews',
  'email-and-sms',
  'loyalty-and-rewards',
  'chat-and-support',
  'subscriptions',
  'upsell-and-bundles',
  'shipping-and-returns',
  'wishlist-and-back-in-stock',
  'currency-and-translation',
  'page-builders-and-sections',
];
export interface AppTag {
  label: string;
  name: string;
  full: string;
  href: string;
}
type TaggableApp = {
  short_name: string;
  name: string;
  href: string;
  category: { slug: string } | null;
};
export function appTags(apps: readonly TaggableApp[], max: number): AppTag[] {
  return TAG_ORDER.flatMap((slug) => {
    const app = apps.find((a) => jobSlug(a.category) === slug);
    return app
      ? [
          {
            label: JOBS[slug]!.tag,
            name: brandName(app.short_name),
            full: app.name,
            href: app.href,
          },
        ]
      : [];
  }).slice(0, max);
}

const INDUSTRY_STORES: Record<string, string> = {
  activewear: 'activewear stores',
  apparel: 'apparel stores',
  'bags-and-accessories': 'bag and accessory stores',
  beauty: 'beauty stores',
  electronics: 'electronics stores',
  'food-and-drink': 'food and drink stores',
  footwear: 'footwear stores',
  'health-and-wellness': 'health and wellness stores',
  'home-and-garden': 'home and garden stores',
  jewelry: 'jewelry stores',
  'kids-and-baby': 'kids and baby stores',
  pets: 'pet stores',
  'sports-and-outdoors': 'sports and outdoor stores',
  'toys-and-hobbies': 'toy and hobby stores',
};
export const industryStores = (i: { slug: string; name: string }) =>
  INDUSTRY_STORES[i.slug] ?? `${i.name.toLowerCase().replace('&', 'and')} stores`;

export const percent = (share: number) => {
  const p = share * 100;
  return p > 0 && p < 1 ? 'under 1%' : `${Math.round(p)}%`;
};
const points = (x: { share: number; overall_share: number }) => x.share - x.overall_share;

/** The job this industry covers far more often than the rest, if there is one. */
export function standoutJob(d: Insights): InsightJob | null {
  const [top] = d.jobs
    .filter((j) => j.stores >= 5 && JOBS[j.category.slug] && points(j) >= 0.05)
    .sort((a, b) => points(b) - points(a));
  return top ?? null;
}
export const jobSentence = (j: InsightJob, stores: string) =>
  `${percent(j.share)} of ${stores} run ${JOBS[j.category.slug]!.run}, against ${percent(j.overall_share)} across all industries`;

/** Apps this industry uses at least 1.8 times as often as the rest, the clearest first. */
export function standoutApps(
  d: Insights,
  max: number,
): (InsightApp & { job: string; times: number })[] {
  return d.jobs
    .filter((j) => !QUIET.has(j.category.slug))
    .flatMap((j) => j.apps.map((a) => ({ ...a, job: jobName(j.category.slug, j.category.name) })))
    .filter((a) => a.stores >= 4 && a.share >= 1.8 * a.overall_share)
    .sort((a, b) => points(b) - points(a) || b.stores - a.stores)
    .slice(0, max)
    .map((a) => ({ ...a, times: a.share / a.overall_share }));
}

// ---- One factual line per pair ---------------------------------------------------------------
const freePlan = (a: AppListItem) => !!a.pricing.free_plan && !a.pricing.free_to_install;
const from = (a: AppListItem) => a.pricing.from_cents || null;
const month = (cents: number) => `${formatPrice(cents)} a month`;

/** The clearest difference between two apps: the price if it differs, else what merchants use. */
export function appDifference(a: AppListItem, b: AppListItem, scanned: number): string {
  const [x, y] = [brandName(a.short_name), brandName(b.short_name)];
  const [fa, fb] = [from(a), from(b)];
  const used = `We found ${x} on ${formatCount(a.usage.stores)} of ${formatCount(scanned)} stores and ${y} on ${formatCount(b.usage.stores)}.`;
  if (fa && fb) {
    if (fa === fb && freePlan(a) && freePlan(b) && a.reviews && b.reviews)
      return `Both have a free plan and start at ${month(fa)}. ${x} has ${formatCount(a.reviews)} App Store reviews, ${y} has ${formatCount(b.reviews)}.`;
    if (freePlan(a) !== freePlan(b)) {
      const [free, paid] = freePlan(a) ? [a, b] : [b, a];
      const name = (i: AppListItem) => brandName(i.short_name);
      return `${name(free)} has a free plan and paid plans from ${month(from(free)!)}. ${name(paid)} starts at ${month(from(paid)!)}.`;
    }
    if (Math.max(fa, fb) >= 1.5 * Math.min(fa, fb))
      return `Paid plans start at ${month(fa)} for ${x} and ${month(fb)} for ${y}.`;
  }
  return used;
}
