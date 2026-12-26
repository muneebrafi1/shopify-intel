/** The question behind each app category: how someone would ask for the job, not our label. */
const QUESTIONS: Record<string, string> = {
  'accounts-and-login': 'Which customer account app should I use?',
  'ads-and-channels': 'Where should I advertise and sell?',
  'affiliate-and-referral': 'Which affiliate app should I use?',
  analytics: 'Which analytics app should I use?',
  'cart-and-checkout': 'What should I add to my cart?',
  'chat-and-support': 'Which support app should I use?',
  'currency-and-translation': 'How do I sell in other countries?',
  'email-and-sms': 'Which email and SMS app should I use?',
  'loyalty-and-rewards': 'Which loyalty app should I use?',
  'page-builders-and-sections': 'Which page builder should I use?',
  'payments-and-bnpl': 'Which pay later option should I show?',
  'popups-and-social-proof': 'Which popup or bar should I use?',
  'privacy-and-security': 'Which cookie or accessibility app should I use?',
  'product-options-and-sizing': 'How do I add options or size charts?',
  reviews: 'Which reviews app should I use?',
  'search-and-merchandising': 'Which search app should I use?',
  'seo-and-speed': 'Which SEO or speed app should I use?',
  'shipping-and-returns': 'Which returns app should I use?',
  'store-design': 'Which small design app do I need?',
  subscriptions: 'Which subscriptions app should I use?',
  'testing-and-personalization': 'Which testing app should I use?',
  'upsell-and-bundles': 'Which upsell app should I use?',
  'video-and-ugc': 'How do I show Instagram and video?',
  'wishlist-and-back-in-stock': 'Which back in stock app should I use?',
};
export const jobQuestion = (slug: string, name: string) =>
  QUESTIONS[slug] ?? `Which ${name.toLowerCase()} app should I use?`;
