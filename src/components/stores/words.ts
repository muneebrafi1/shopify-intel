/**
 * Wording for the stores pages: app jobs in a word or two, prices and short sentences built from
 * the data. Nothing here states a figure of its own. (What each job does, in a sentence, comes
 * from ~/components/apps/jobs.)
 */
import type { StoreDetail } from '~/server/api/v1/types';
import { formatPrice, tidyAppName } from '~/lib/format';

interface JobWords {
  /** Heading for the job, its name in the data: "Email and SMS". */
  title: string;
  /** Label in a swing tag: "Email". */
  tag: string;
  /** "Klaviyo for email". */
  use: string;
  /** What these apps do for the store, in a few words. */
  does?: string;
}

const WORDS: Record<string, Omit<JobWords, 'title'>> = {
  'email-and-sms': {
    tag: 'Email',
    use: 'for email',
    does: 'Sends campaigns and cart reminders',
  },
  reviews: {
    tag: 'Reviews',
    use: 'for reviews',
    does: 'Collects ratings and shows them',
  },
  subscriptions: {
    tag: 'Subscriptions',
    use: 'for subscriptions',
    does: 'Repeat orders on a schedule',
  },
  'loyalty-and-rewards': {
    tag: 'Loyalty',
    use: 'for loyalty',
    does: 'Points and credit for coming back',
  },
  'upsell-and-bundles': {
    tag: 'Upsell',
    use: 'for upsells',
    does: 'Add-ons, bundles and free gifts',
  },
  'chat-and-support': {
    tag: 'Support',
    use: 'for support',
    does: 'Answers customers from one inbox',
  },
  'search-and-merchandising': {
    tag: 'Search',
    use: 'for search',
    does: 'Site search, filters and product order',
  },
  'video-and-ugc': {
    tag: 'Photos and video',
    use: 'for customer photos and video',
    does: 'Social posts and videos on the page',
  },
  'wishlist-and-back-in-stock': {
    tag: 'Wishlist',
    use: 'for wishlists and stock alerts',
    does: 'Saved items and restock alerts',
  },
  'shipping-and-returns': {
    tag: 'Returns',
    use: 'for returns',
    does: 'Returns, exchanges and delivery cover',
  },
  'currency-and-translation': {
    tag: 'Selling abroad',
    use: 'for selling abroad',
    does: 'Local prices, languages and duties',
  },
  'payments-and-bnpl': {
    tag: 'Pay later',
    use: 'for pay later',
    does: 'Shows installments next to the price',
  },
  'privacy-and-security': {
    tag: 'Privacy',
    use: '',
    does: 'Cookie consent, accessibility or fraud checks',
  },
  'affiliate-and-referral': {
    tag: 'Affiliates',
    use: 'for affiliates',
    does: 'Tracks sales from creators and partners',
  },
  'product-options-and-sizing': {
    tag: 'Options',
    use: 'for product options',
    does: 'Extra options, swatches and size help',
  },
  'popups-and-social-proof': {
    tag: 'Popups',
    use: 'for popups',
    does: 'Popups, bars and countdowns',
  },
  'cart-and-checkout': {
    tag: 'Cart',
    use: 'for the cart',
    does: 'Order limits and cart extras',
  },
  'page-builders-and-sections': {
    tag: 'Pages',
    use: 'for building pages',
    does: 'Pages beyond what the theme offers',
  },
  'testing-and-personalization': {
    tag: 'Testing',
    use: 'for testing',
    does: 'Tests prices, offers and pages',
  },
  'ads-and-channels': {
    tag: 'Ads',
    use: 'for ads',
    does: 'Product feeds, ads and mobile apps',
  },
  analytics: {
    tag: 'Analytics',
    use: 'for analytics',
    does: 'Shows where orders come from',
  },
  'seo-and-speed': {
    tag: 'SEO',
    use: 'for SEO',
    does: 'Search listings and page speed',
  },
  'store-design': {
    tag: 'Design',
    use: 'for design extras',
    does: 'Badges, fonts, bookings and small extras',
  },
};

export function jobWords(cat: { slug: string; name: string } | null): JobWords {
  if (!cat) return { title: 'Other', tag: 'App', use: '' };
  const words = WORDS[cat.slug] ?? { tag: cat.name, use: `for ${cat.name.toLowerCase()}` };
  return { title: cat.name, ...words };
}

/** Brands whose name cannot be read off the detection slug of an app we have no page for. */
const DETECTED: Record<string, string> = {
  onetrust: 'OneTrust',
  'heatmap-com': 'Heatmap',
  mntn: 'MNTN',
  iubenda: 'iubenda',
  'geoip-country-redirect': 'GeoIP Country Redirect',
  'usablenet-assistive': 'UsableNet Assistive',
  'swap-shipping-returns': 'Swap Shipping and Returns',
  savedby: 'SavedBy',
  'ab-tasty': 'AB Tasty',
  'yoast-seo': 'Yoast SEO',
  shoppinggives: 'ShoppingGives',
  digitalgenius: 'DigitalGenius',
  'siena-ai': 'Siena AI',
  'builder-io': 'Builder.io',
  'ada-support': 'Ada',
  pickystory: 'PickyStory',
  sendinblue: 'Brevo',
};
/** The name of an app we found but have not matched to an App Store listing. */
export const detectedName = (slug: string): string => DETECTED[slug] ?? tidyAppName(null, slug);

/** The jobs a visitor asks about first, in the order a sentence or a row of tags names them. */
export const ASKED_FIRST = [
  'email-and-sms',
  'reviews',
  'subscriptions',
  'loyalty-and-rewards',
  'upsell-and-bundles',
  'chat-and-support',
  'search-and-merchandising',
  'video-and-ugc',
  'wishlist-and-back-in-stock',
  'shipping-and-returns',
  'currency-and-translation',
];

/** One app per job, the jobs people ask about first. */
export function keyApps(groups: StoreDetail['apps']['groups'], max: number) {
  const place = (slug?: string) => {
    const i = ASKED_FIRST.indexOf(slug ?? '');
    return i === -1 ? 99 : i;
  };
  return [...groups]
    .filter((g) => g.category && g.apps.length > 0)
    .sort((a, b) => place(a.category?.slug) - place(b.category?.slug))
    .slice(0, max)
    .map((g) => ({ app: g.apps[0]!, job: jobWords(g.category) }));
}

export const joinList = (xs: readonly string[]): string =>
  xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

/** Price of an app in words, or null when its listing has none we could read. */
export function appPrice(p: {
  free_plan: boolean | null;
  from_cents: number | null;
  free_to_install?: boolean | undefined;
}): string | null {
  const paid = p.from_cents !== null && p.from_cents > 0 ? formatPrice(p.from_cents) : null;
  if (p.free_plan && !p.free_to_install)
    return paid ? `Free plan, then from ${paid} a month` : 'Free to install';
  if (paid) return `From ${paid} a month`;
  return p.free_plan ? 'Free to install' : null;
}

/** 0.312 → "31%"; anything above zero but under one percent reads "under 1%". */
export function share(part: number, whole: number): string {
  if (whole <= 0) return '0%';
  const pct = (part / whole) * 100;
  return pct > 0 && pct < 1 ? 'under 1%' : `${Math.round(pct)}%`;
}

const SMALL = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/** Small whole numbers as words, for running text. */
export const inWords = (n: number): string => SMALL[n] ?? n.toLocaleString('en-US');
