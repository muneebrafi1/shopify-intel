/** Number and sentence helpers for guides, so live figures always read as plain English. */
import { formatCount, formatDate, formatPrice } from '~/lib/format';

/** 0.742 → "74%", 0.004 → "under 1%". */
export function pct(share: number): string {
  if (share > 0 && share < 0.01) return 'under 1%';
  return `${Math.round(share * 100)}%`;
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** Small whole numbers as words in running text: 7 → "seven", 14 → "14", 6.5 → "6.5". */
export const word = (n: number): string => WORDS[n] ?? formatCount(n);
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** ["a", "b", "c"] → "a, b and c". */
export function join(items: readonly string[], last = 'and'): string {
  if (items.length < 2) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} ${last} ${items[items.length - 1]}`;
}

/** How a leads b, in words that stay true when the counts move. */
export function lead(a: number, b: number): string {
  const r = b > 0 ? a / b : Infinity;
  if (r >= 2.05) return 'more than twice as many as';
  if (r >= 1.9) return 'about twice as many as';
  if (r >= 1.15) return 'more than';
  return 'a little more than';
}

/** "17 Nov to 1 Dec 2026", or one date when both are the same day. */
export function dateRange(from: string | null, to: string | null): string {
  if (!from || !to) return formatDate(to ?? from);
  const [a, b] = [formatDate(from), formatDate(to)];
  if (a === b) return b;
  const [year, yearB] = [a.slice(-4), b.slice(-4)];
  return `${year === yearB ? a.slice(0, -5) : a} to ${b}`;
}

/** Plain names for section types, the way a shop owner would say them. */
const PLAIN: Record<string, string> = {
  'announcement-bar': 'Announcement bar',
  header: 'Header and menu',
  hero: 'Banner',
  slideshow: 'Slideshow',
  'image-with-text': 'Image with text',
  'logo-list': 'Logos',
  'featured-collection': 'Product row',
  'collection-list': 'Category tiles',
  'product-grid': 'Product grid',
  upsell: 'Related products',
  'product-gallery': 'Product photos',
  'buy-box': 'Buy box',
  'product-details': 'Details',
  testimonials: 'Quotes',
  'ugc-gallery': 'Customer photos',
  newsletter: 'Email sign-up',
  'rich-text': 'Text block',
  loyalty: 'Rewards',
};
export const plainType = (type: { slug: string; name: string }): string =>
  PLAIN[type.slug] ?? type.name;

/** An app's published price in a few words; null when the listing gave none. */
export function appPrice(app: {
  free_plan: boolean | null;
  from_cents: number | null;
}): string | undefined {
  const from = app.from_cents ? formatPrice(app.from_cents) : null;
  if (app.free_plan) return from ? `free plan, then ${from}/mo` : 'free to install';
  return from ? `from ${from}/mo` : undefined;
}

/** Value below which `share` (0..1) of the counted stores fall. */
export function quantile(
  counts: readonly { apps: number; stores: number }[],
  share: number,
): number {
  const total = counts.reduce((n, c) => n + c.stores, 0);
  let seen = 0;
  for (const c of counts) {
    seen += c.stores;
    if (seen >= total * share) return c.apps;
  }
  return counts[counts.length - 1]?.apps ?? 0;
}

/** App jobs as a shop owner would say them, in sentence case. */
const JOBS: Record<string, string> = {
  'email-and-sms': 'Email and SMS',
  reviews: 'Reviews',
  'privacy-and-security': 'Consent and accessibility',
  'chat-and-support': 'Customer support',
  'upsell-and-bundles': 'Upsells and bundles',
  'loyalty-and-rewards': 'Loyalty',
  'affiliate-and-referral': 'Affiliates and creators',
  'wishlist-and-back-in-stock': 'Wishlist and back in stock',
  'video-and-ugc': 'Video and customer photos',
  'shipping-and-returns': 'Shipping and returns',
  subscriptions: 'Subscriptions',
  'testing-and-personalization': 'Testing and personalisation',
  'currency-and-translation': 'Currency and language',
  'product-options-and-sizing': 'Product options and sizing',
  'search-and-merchandising': 'Search',
  'ads-and-channels': 'Ads and sales channels',
  'page-builders-and-sections': 'Page builders',
  'payments-and-bnpl': 'Pay later',
  analytics: 'Analytics',
  'seo-and-speed': 'SEO and speed',
  'cart-and-checkout': 'Cart',
  'popups-and-social-proof': 'Pop-ups and countdowns',
};
export const jobName = (category: { slug: string; name: string }): string =>
  JOBS[category.slug] ?? category.name;
/** For the middle of a sentence; keeps SMS and SEO in capitals. */
export const jobInText = (category: { slug: string; name: string }): string => {
  const name = jobName(category);
  return /^[A-Z]{2}/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);
};

/** Section types in the plural, for the middle of a sentence. */
const PLURALS: Record<string, string> = {
  hero: 'banners',
  slideshow: 'slideshows',
  'image-with-text': 'images with text',
  'featured-collection': 'product rows',
  'buy-box': 'buy boxes',
  'product-grid': 'product grids',
  newsletter: 'email sign-ups',
  'rich-text': 'text blocks',
  video: 'videos',
  faq: 'FAQs',
  'recently-viewed': 'recently viewed products',
  'shipping-bar': 'free shipping bars',
  'collection-header': 'collection headers',
};
export const typesInText = (type: { slug: string; name: string }): string =>
  PLURALS[type.slug] ?? plainType(type).toLowerCase();

/** The banner sentence of the home page guide, true for any mix of banners and slideshows. */
export function openingPicture(hero: number, slideshow: number): string {
  // One page can have both, so the larger share is what we can be sure of.
  const sure = Math.max(hero, slideshow);
  if (sure >= 0.5) return 'Most stores open with one big picture.';
  return 'The big picture at the top is common, but not universal.';
}

/** "4% of footwear stores", or "no footwear stores" when we found none. */
export const ofStores = (share: number, kind: string): string =>
  share === 0 ? `no ${kind} stores` : `${pct(share)} of ${kind} stores`;
