/**
 * What we call each app category. One name per job, in plain words, used by the database (and so
 * by every page and the API) and by the few places that need a name without a query. The slug
 * comes from the App Store export and never changes; to rename a job, edit it here.
 */
export const JOB_NAMES: Record<string, string> = {
  'accounts-and-login': 'Accounts and login',
  'ads-and-channels': 'Ads and sales channels',
  'affiliate-and-referral': 'Affiliates and referrals',
  analytics: 'Analytics',
  'cart-and-checkout': 'Cart and checkout',
  'chat-and-support': 'Customer support',
  'currency-and-translation': 'Currency and language',
  'email-and-sms': 'Email and SMS',
  'loyalty-and-rewards': 'Loyalty',
  'page-builders-and-sections': 'Page builders',
  'payments-and-bnpl': 'Pay later',
  'popups-and-social-proof': 'Popups and banners',
  'privacy-and-security': 'Privacy and security',
  'product-options-and-sizing': 'Product options and sizing',
  reviews: 'Reviews',
  'search-and-merchandising': 'Search and filters',
  'seo-and-speed': 'SEO and speed',
  'shipping-and-returns': 'Shipping and returns',
  'store-design': 'Store design',
  subscriptions: 'Subscriptions',
  'testing-and-personalization': 'Testing and personalization',
  'upsell-and-bundles': 'Upsells and bundles',
  'video-and-ugc': 'Video and customer photos',
  'wishlist-and-back-in-stock': 'Wishlist and back in stock',
};

/** The name of a job, wherever its name in the data came from. */
export const jobName = (job: { slug: string; name: string }): string =>
  JOB_NAMES[job.slug] ?? job.name;
