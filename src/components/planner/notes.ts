/**
 * One thing to know about the bill for each kind of app, shown where the app is chosen. Written by
 * hand, in line with the checks in ~/components/apps/jobs: only what holds for the whole job, no
 * figures. A job without a note has nothing to warn about.
 */
export const COST_NOTES: Record<string, string> = {
  'email-and-sms': 'Most charge by the number of contacts. Texts are billed one by one.',
  reviews: 'Free plans often cap your monthly orders or review requests.',
  'upsell-and-bundles':
    'Some charge a flat fee. Others step up with your orders or the extra sales they count.',
  'chat-and-support': 'Helpdesks charge per person, per ticket or per automated answer.',
  'loyalty-and-rewards': 'Plans often step up with monthly orders or members.',
  subscriptions: 'Many also take a percentage or a few cents of each subscription order.',
  'shipping-and-returns':
    'Some cost you little because the shopper is offered paid delivery cover at checkout.',
  'search-and-merchandising': 'Often priced by searches, orders or number of products.',
  'payments-and-bnpl': 'The provider charges you for each order instead of a monthly fee.',
  'page-builders-and-sections': 'Plans often limit how many pages you can publish.',
  'currency-and-translation':
    'Shopify Markets already shows local prices, and Shopify’s Translate & Adapt app is free.',
  'ads-and-channels':
    'Google, Meta and TikTok each have their own free app. What you spend on ads comes on top.',
  'affiliate-and-referral': 'What you pay creators and partners comes on top of the app.',
  'testing-and-personalization':
    'A test needs many orders before you can trust it. A small store can leave this for later.',
  'store-design':
    'Badges, tabs, fonts and large menus are built into many themes. Look there first.',
};
