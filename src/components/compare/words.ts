/** Wording shared by the compare and alternatives pages. */

/**
 * Listing names carry sales text. This keeps the part people say: "Hulk Product Options, Variants"
 * → "Hulk Product Options", "Polar:AI Platform for commerce" → "Polar". A "Klaviyo: Product
 * Reviews" keeps both halves, because the first alone is another app.
 */
export function sayName(shortName: string): string {
  const name = shortName
    .replace(/[℠®™]/g, '')
    .replace(/[\u2010\u2011]/g, '-')
    .replace(/^([\w ]{4,}):(?=\S).*$/, '$1')
    .replace(/:\s+/, ' ')
    .replace(/\s*,.*$/, '')
    .replace(/\s+(?:on-site|pay-over-time) messaging$/i, '')
    .replace(/\s+script install$/i, '')
    .replace(/\s*\++$/, '')
    .replace(/^PC - /, 'PC ')
    .trim();
  return name || shortName;
}

export const joinAnd = (items: readonly string[]) => join(items, 'and');
export const joinOr = (items: readonly string[]) => join(items, 'or');
function join(items: readonly string[], word: string): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} ${word} ${items[items.length - 1]}`;
}

/** Lower-cases the first letter unless the word is a name or an acronym ("SEO", "Email" is not). */
export const lowerFirst = (s: string) =>
  /^(?:[A-Z]{2,}|Shopify|Shop\b|Google|Instagram|TikTok|EU\b)/.test(s)
    ? s
    : s.charAt(0).toLowerCase() + s.slice(1);

const INDUSTRY_WORDS: Record<string, string> = {
  apparel: 'clothing',
  'home-and-garden': 'home',
  'food-and-drink': 'food',
  beauty: 'beauty',
  jewelry: 'jewelry',
  'bags-and-accessories': 'bag',
  'health-and-wellness': 'wellness',
  footwear: 'footwear',
  'sports-and-outdoors': 'sports',
  'kids-and-baby': 'kids',
  'toys-and-hobbies': 'toy',
  pets: 'pet',
  activewear: 'activewear',
  electronics: 'electronics',
};
/** One word per industry, to sit before "stores": "pet stores", "beauty and jewelry stores". */
export const industryWord = (slug: string, name: string) =>
  INDUSTRY_WORDS[slug] ?? name.toLowerCase();

/** The App Store's category names, as what someone would want: "Helpdesk" → "a support desk". */
const JOB_WORDS: Record<string, string> = {
  Accessibility: 'accessibility tools',
  Ads: 'to run ads',
  'Affiliate programs': 'an affiliate program',
  Analytics: 'analytics',
  'Badges and icons': 'badges on your products',
  Banners: 'a banner',
  'Cart customization': 'to change what the cart does',
  Chat: 'chat on your store',
  'Cookie consent': 'a cookie banner',
  'Countdown timer': 'a countdown timer',
  'Currency and translation': 'other languages and currencies',
  'Email marketing': 'email and SMS campaigns',
  Discounts: 'discounts',
  'Event booking': 'to take bookings',
  Forms: 'forms on your store',
  Geolocation: 'to send visitors to the right country',
  'Gift cards': 'gift cards',
  Helpdesk: 'a support desk',
  'Image gallery': 'an image gallery',
  'Loyalty and rewards': 'a loyalty program',
  Marketplaces: 'to sell on other channels',
  'Mobile app builder': 'your own mobile app',
  'Order editing': 'to edit orders after checkout',
  'Order tracking': 'order tracking',
  'Page builder': 'to build pages',
  'Payment experience': 'other ways to pay',
  'Pop-ups': 'pop-ups',
  'Pricing optimization': 'to test prices',
  'Product bundles': 'bundles and gifts',
  'Product comparison': 'help choosing a product',
  'Product reviews': 'product reviews',
  'Product variants': 'more product options',
  'Returns and exchanges': 'to handle returns',
  SEO: 'to be found in search',
  'Search and filters': 'better search and filters',
  'Social proof': 'social proof',
  'Stock alerts': 'back in stock alerts',
  Subscriptions: 'to sell subscriptions',
  'Upsell and cross-sell': 'upsells',
  'Video and livestream': 'shoppable video',
  Wishlists: 'a wishlist',
};
export const jobWords = (appStoreCategory: string) =>
  JOB_WORDS[appStoreCategory] ?? lowerFirst(appStoreCategory);

/** 0.2376 → "24%"; small shares keep a decimal so they never read as 0. */
export function sharePct(share: number): string {
  const pct = share * 100;
  if (pct === 0) return '0%';
  if (pct < 0.1) return 'under 0.1%';
  return `${pct >= 10 ? Math.round(pct) : pct.toFixed(1).replace(/\.0$/, '')}%`;
}
