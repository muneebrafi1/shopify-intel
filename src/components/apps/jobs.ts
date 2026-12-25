/**
 * What each kind of app does for a store, in plain words, and what to check before choosing one.
 * Keyed by app category slug. Written by hand: only things that hold for the whole job, no figures
 * (numbers on the pages come from the API). No imports, so ops scripts can read it too.
 */
export interface Check {
  title: string;
  text: string;
}
export interface Job {
  /** "reviews apps": used in titles and sentences. */
  plural: string;
  /** "a reviews app". */
  one: string;
  /** What these apps do, as a sentence that starts with "They". */
  does: string;
  checks: Check[];
}

export const JOBS: Record<string, Job> = {
  'email-and-sms': {
    plural: 'email and SMS apps',
    one: 'an email or SMS app',
    does: 'They collect addresses and phone numbers, then send campaigns, welcome messages and reminders about abandoned carts.',
    checks: [
      {
        title: 'Price it at next year’s list size',
        text: 'Most email apps charge by the number of contacts, not by the emails you send. Work out the cost at the list you expect in a year, and check whether people who unsubscribed still count.',
      },
      {
        title: 'Treat SMS as a separate bill',
        text: 'Texts are usually charged one by one, and the rate depends on the country you send to. Look up your main countries before you plan on SMS.',
      },
      {
        title: 'Look for the first four flows',
        text: 'Welcome, abandoned cart, abandoned browse and after-purchase messages should be ready to switch on, not something you have to build.',
      },
      {
        title: 'Check its signup forms first',
        text: 'If the app has good forms of its own you may not need a second app for popups. In countries that expect it, make sure the forms can ask people to confirm by email.',
      },
      {
        title: 'Know what a move would cost',
        text: 'Contacts export easily. Flows, templates and engagement history usually do not, so changing apps later means rebuilding them.',
      },
    ],
  },
  reviews: {
    plural: 'reviews apps',
    one: 'a reviews app',
    does: 'They ask customers for a rating after delivery, then show the stars, photos and comments on your product pages.',
    checks: [
      {
        title: 'Find the limit on the free plan',
        text: 'Some free plans cap your monthly orders or review requests. Others keep photo reviews or your own branding for paid plans. Compare the cap with the orders you had last month.',
      },
      {
        title: 'Make sure you can take your reviews with you',
        text: 'Ask for a sample export before you commit. You want the text, photos, dates and star ratings in a file another app can import.',
      },
      {
        title: 'Test the stars for Google',
        text: 'Star ratings can only appear in search results when the app adds review data to your product pages. After installing, run one product through Google’s Rich Results Test.',
      },
      {
        title: 'Look at it on a phone',
        text: 'Review widgets load their own script and photos. Open a store that runs the app on your phone and watch how long the reviews take to appear.',
      },
    ],
  },
  'upsell-and-bundles': {
    plural: 'upsell and bundle apps',
    one: 'an upsell or bundle app',
    does: 'They suggest an add-on, a bundle or a volume discount on the product page, in the cart or after checkout.',
    checks: [
      {
        title: 'Decide where the offer should appear',
        text: 'Product page, cart, checkout and the page after payment are different features, and few apps do all four well. Offers inside the checkout steps need Shopify Plus.',
      },
      {
        title: 'Read how the price grows',
        text: 'Some apps charge a flat fee. Others step up with your orders, or with the revenue they count as theirs. Find out how they count it.',
      },
      {
        title: 'Ask how a bundle is stored in the order',
        text: 'If a bundle is sold as its separate items, stock and partial returns keep working. If it is sold as one item, both get harder.',
      },
      {
        title: 'Try it with a discount code',
        text: 'Place a test order with a bundle, a code and an automatic discount together. Not every combination is allowed, and the shopper only finds out at checkout.',
      },
      {
        title: 'Check what happens to your cart drawer',
        text: 'Several of these apps replace the theme’s cart drawer with their own. Look at it on a phone, and check that your other cart apps still show up.',
      },
    ],
  },
  'chat-and-support': {
    plural: 'chat and support apps',
    one: 'a chat or support app',
    does: 'They put a chat button on the store and bring email, chat and social messages into one inbox.',
    checks: [
      {
        title: 'Decide who will answer',
        text: 'A chat button with nobody behind it annoys people. Check that it can turn into a contact form outside your hours.',
      },
      {
        title: 'Count last month’s messages first',
        text: 'Helpdesks charge per person, per ticket or per automated answer. The same app can be cheap or expensive depending on how many messages you get.',
      },
      {
        title: 'Start with the free option',
        text: 'Shopify Inbox is free and covers basic chat. A helpdesk earns its price once several people answer, or messages come in from many places.',
      },
      {
        title: 'Look for the order next to the message',
        text: 'Your team should be able to see, refund and edit the order without leaving the conversation.',
      },
    ],
  },
  'loyalty-and-rewards': {
    plural: 'loyalty apps',
    one: 'a loyalty app',
    does: 'They give points, store credit or perks for buying again, and often a reward for referring a friend.',
    checks: [
      {
        title: 'Ask whether people buy again',
        text: 'Points work for things customers run out of. If most people buy from you once, store credit or a referral reward is easier to explain and to run.',
      },
      {
        title: 'Price your busiest month',
        text: 'Plans often step up with monthly orders or members. Check what you would pay in the month of your biggest sale.',
      },
      {
        title: 'Redeem a reward as a customer',
        text: 'Follow it from the account page to the checkout on a phone. A code that has to be copied and pasted is easy to lose.',
      },
      {
        title: 'Set an expiry date from the start',
        text: 'Unused points are discounts you still owe. Check that you can set when they expire and see the total outstanding.',
      },
    ],
  },
  'wishlist-and-back-in-stock': {
    plural: 'wishlist and back in stock apps',
    one: 'a wishlist or back in stock app',
    does: 'They let shoppers save products, or ask to be told when a sold-out size is back.',
    checks: [
      {
        title: 'See who sends the alert',
        text: 'Some apps send the email themselves, others pass the request to the email app you already use. The second keeps your contacts and your design in one place.',
      },
      {
        title: 'Alert for the exact size',
        text: 'A shopper waiting for a medium does not want to hear that the small is back. Check that alerts work per variant.',
      },
      {
        title: 'Test it without an account',
        text: 'Most visitors are not logged in. See whether a guest can save a list, and whether it is still there on their next visit.',
      },
      {
        title: 'Use the waiting list to reorder',
        text: 'The number of people waiting for each variant tells you what to restock. Make sure you can see it and export it.',
      },
    ],
  },
  'video-and-ugc': {
    plural: 'video and customer photo apps',
    one: 'a video or customer photo app',
    does: 'They bring Instagram posts, customer photos and short videos onto your pages, often with a buy link.',
    checks: [
      {
        title: 'Get permission to repost',
        text: 'A customer’s photo is still theirs. Check whether the app asks for the right to use it and keeps a record of the answer.',
      },
      {
        title: 'Watch the weight',
        text: 'A wall of photos and videos is heavy. It should load when the shopper scrolls to it, and videos should not play until they are on screen.',
      },
      {
        title: 'Know what happens when the connection drops',
        text: 'Instagram connections expire and need to be renewed. See whether the app warns you, and what shoppers see until you fix it.',
      },
      {
        title: 'Try to buy from a video',
        text: 'If shoppable posts are the reason you want the app, check that the size can be picked and added to the cart without leaving the video.',
      },
    ],
  },
  subscriptions: {
    plural: 'subscription apps',
    one: 'a subscription app',
    does: 'They let customers order on a schedule, and skip, change or cancel it themselves.',
    checks: [
      {
        title: 'Try the simple version first',
        text: 'Shopify has a free subscriptions app with the basics. If all you need is subscribe and save on a few products, start there.',
      },
      {
        title: 'Add up the fee on every order',
        text: 'Many plans take a percentage or a few cents of each subscription order on top of the monthly price. Compare the total at the volume you expect.',
      },
      {
        title: 'Skip, swap and cancel as a customer',
        text: 'If the customer page makes any of these hard, the requests land in your inbox instead.',
      },
      {
        title: 'Ask how subscribers would move',
        text: 'Active subscriptions are tied to saved cards. Before you sign, ask both the old and the new app how those are handed over.',
      },
      {
        title: 'Check your payment provider',
        text: 'Subscriptions only work with payment gateways that support them. Confirm yours does, in every country you sell to.',
      },
    ],
  },
  'shipping-and-returns': {
    plural: 'shipping and returns apps',
    one: 'a shipping or returns app',
    does: 'They run your returns page, offer exchanges, and some sell delivery cover at the checkout.',
    checks: [
      {
        title: 'Find out who pays',
        text: 'Some of these apps cost the store little because the shopper is offered paid delivery cover. Decide whether you want that fee in your cart.',
      },
      {
        title: 'Test an exchange',
        text: 'A shopper should be able to swap a size, or pick something at a different price, without waiting for a refund first.',
      },
      {
        title: 'Check your carrier and country',
        text: 'Return labels depend on the carriers the app works with. Look for yours, and for the countries where your returns come from.',
      },
      {
        title: 'Write down your rules first',
        text: 'Return window, final sale items, who pays the postage, faulty goods. Then check that each rule can be set by product or by reason.',
      },
    ],
  },
  'privacy-and-security': {
    plural: 'privacy, accessibility and fraud apps',
    one: 'a privacy, accessibility or fraud app',
    does: 'They show the cookie banner, answer data requests, add accessibility tools or stop risky orders.',
    checks: [
      {
        title: 'Name the problem you have',
        text: 'This group covers three separate jobs: cookie consent, accessibility and fraud. One app rarely does all three.',
      },
      {
        title: 'Try the built-in banner first',
        text: 'Shopify has its own privacy settings with a cookie banner. Set that up before you pay for another one.',
      },
      {
        title: 'Check that refusing really refuses',
        text: 'Open your store in a private window, decline cookies, and see whether your ad and analytics tags still run. If they do, the banner is only decoration.',
      },
      {
        title: 'Do not rely on an accessibility widget',
        text: 'A help button on top of the page does not add missing image descriptions or fix weak contrast in the theme. Fix those in the theme, and treat the widget as an extra.',
      },
    ],
  },
  'affiliate-and-referral': {
    plural: 'affiliate apps',
    one: 'an affiliate app',
    does: 'They give creators and partners a link or a code, and track the sales it brings.',
    checks: [
      {
        title: 'Choose between tracking and introductions',
        text: 'Some apps only track the links you hand out. Others come with a marketplace of creators. Know which one you need before comparing prices.',
      },
      {
        title: 'Add the network’s cut to the commission',
        text: 'A network can take its own percentage of each sale on top of what the creator earns. Add the two before you set a rate.',
      },
      {
        title: 'See how partners get paid',
        text: 'Payouts, currencies and tax forms take time every month if you do them by hand. Check what the app does for you.',
      },
      {
        title: 'Plan for leaked codes',
        text: 'Coupon sites pick up creator codes. Check that you can limit a code, or spot orders that came from a coupon site.',
      },
    ],
  },
  'product-options-and-sizing': {
    plural: 'product option and size chart apps',
    one: 'a product options or size chart app',
    does: 'They add swatches, text and file fields, size charts and paid extras that your theme does not offer.',
    checks: [
      {
        title: 'Check that you still need one',
        text: 'Shopify has raised the number of variants a product can have, and many newer themes show colour swatches. Look there first.',
      },
      {
        title: 'Ask how paid extras are charged',
        text: 'Some apps add a hidden product to the cart for each extra. That can confuse stock counts, discounts and order emails.',
      },
      {
        title: 'Try the quick buttons',
        text: 'Required fields should also hold for quick add, sticky add to cart and Apple Pay. Otherwise orders arrive without the engraving text.',
      },
      {
        title: 'Follow the answer to the packing table',
        text: 'Place a test order and check that the text or file shows on the order, the packing slip and any export you use for production.',
      },
    ],
  },
  'currency-and-translation': {
    plural: 'currency and translation apps',
    one: 'a currency or translation app',
    does: 'They translate the store, show local prices or send visitors to the right country version.',
    checks: [
      {
        title: 'Start with what is included',
        text: 'Shopify Markets handles local currencies and prices per country, and Shopify’s own Translate & Adapt app is free. List what they cannot do for you before you add another app.',
      },
      {
        title: 'Check the price at checkout',
        text: 'Some converters only change the price on the page and still charge in your own currency. Follow one product through to payment.',
      },
      {
        title: 'Give each language its own address',
        text: 'Search engines need a page such as /fr to index. Text that is swapped in the browser after the page loads is not found in search.',
      },
      {
        title: 'Suggest, do not force',
        text: 'Automatic redirects by location annoy travellers and can hide pages from search engines. A small bar that offers the local version is safer.',
      },
    ],
  },
  'search-and-merchandising': {
    plural: 'search and merchandising apps',
    one: 'a search or merchandising app',
    does: 'They replace the theme’s search and filters, and let you pin, boost or sort products in a collection.',
    checks: [
      {
        title: 'Outgrow the free one first',
        text: 'Shopify’s Search & Discovery app is free and adds filters, synonyms and product recommendations. Move on when you can name what it lacks.',
      },
      {
        title: 'Test it with your own words',
        text: 'Type misspellings, product codes and the names your customers use. The results for those matter more than the demo.',
      },
      {
        title: 'Price your peak month',
        text: 'Search apps often charge by searches, orders or number of products. Check the tier for your busiest month, not an average one.',
      },
      {
        title: 'Check how it fits the theme',
        text: 'The results page and filters come from the app, not your theme. Ask whether they use your fonts and product cards, and who sets that up.',
      },
    ],
  },
  'popups-and-social-proof': {
    plural: 'popup and announcement bar apps',
    one: 'a popup or announcement bar app',
    does: 'They show popups, announcement bars, countdown timers and trust badges.',
    checks: [
      {
        title: 'Look in the apps you already have',
        text: 'Your email app probably has signup popups, and most themes have an announcement bar. You may only need to switch them on.',
      },
      {
        title: 'Only count down to a real deadline',
        text: 'A timer that restarts for every visitor is misleading, and consumer law in some countries forbids it.',
      },
      {
        title: 'Keep it small on phones',
        text: 'Google advises against popups that cover the page as soon as someone arrives from search. Use a bar, or wait until the visitor has read something.',
      },
      {
        title: 'Watch the page jump',
        text: 'A bar that arrives late pushes everything down while people are reading. Load a page a few times and see.',
      },
    ],
  },
  'cart-and-checkout': {
    plural: 'cart and checkout apps',
    one: 'a cart or checkout app',
    does: 'They add free shipping bars, order limits and wholesale prices to the cart.',
    checks: [
      {
        title: 'Check your theme settings first',
        text: 'Many paid themes come with a cart drawer and a free shipping bar. Look for them before you install anything.',
      },
      {
        title: 'Test limits with Apple Pay',
        text: 'A minimum or maximum that is only shown in the cart can be skipped with an express button. The app has to stop the order, not just the click.',
      },
      {
        title: 'Know what needs Shopify Plus',
        text: 'Changing the checkout steps themselves is limited to Plus. On other plans these apps work on the cart and the pages before it.',
      },
      {
        title: 'Use one cart app at a time',
        text: 'Two apps that both rewrite the cart tend to fight. Remove the old one, including its app embed, before you try the next.',
      },
    ],
  },
  'payments-and-bnpl': {
    plural: 'pay later apps',
    one: 'a pay later app',
    does: 'They show the “pay in instalments” message next to your price.',
    checks: [
      {
        title: 'The app is only the message',
        text: 'It shows the instalment amount. You also need an account with the provider, and it has to be switched on as a payment method in your store.',
      },
      {
        title: 'Ask for the fee per order',
        text: 'Providers charge the store for each order, often more than a card payment costs. Get the rate for your country before you add the message.',
      },
      {
        title: 'See what you already have',
        text: 'With Shopify Payments, Shop Pay Installments is available in some countries without another app.',
      },
      {
        title: 'Check the price range',
        text: 'Each provider has a minimum and maximum order value, and some products are excluded. The message should disappear when it does not apply.',
      },
    ],
  },
  'ads-and-channels': {
    plural: 'ad and sales channel apps',
    one: 'an ad or sales channel app',
    does: 'They send your products to places such as Google and Meta, run ads, or turn the store into a mobile app.',
    checks: [
      {
        title: 'Use the official channel first',
        text: 'Google, Meta and TikTok each have their own free app for Shopify. A paid feed app is worth it when you need control those do not give.',
      },
      {
        title: 'Look at the feed rules',
        text: 'You want to rewrite titles, leave out products and set prices by country without editing the products themselves.',
      },
      {
        title: 'Count each order once',
        text: 'When two apps send the same purchase to an ad platform, your results look better than they are. Remove the old tracking first.',
      },
    ],
  },
  analytics: {
    plural: 'analytics apps',
    one: 'an analytics app',
    does: 'They record visits, clicks and sales so you can see what brings orders.',
    checks: [
      {
        title: 'Write down the question first',
        text: 'Which ad brought the order, where people get stuck, and why they bought are three questions with three kinds of tool: attribution, session recording and surveys.',
      },
      {
        title: 'Read Shopify’s own reports first',
        text: 'Sales by product, channel and returning customers are already in your admin. Pay for what is missing there.',
      },
      {
        title: 'Respect the cookie banner',
        text: 'The app should wait for consent where the law asks for it. Check that it connects to your cookie banner.',
      },
      {
        title: 'Compare one week with your orders',
        text: 'No tool matches your order list exactly. Pick a normal week, compare the totals, and know the gap before you act on the numbers.',
      },
    ],
  },
  'testing-and-personalization': {
    plural: 'testing and personalization apps',
    one: 'a testing or personalization app',
    does: 'They show different prices, pages or products to different visitors, and measure which sells more.',
    checks: [
      {
        title: 'Be sure you have enough orders',
        text: 'A small difference needs a lot of orders on each side before you can trust it. With a small store, clearer photos and pages come first.',
      },
      {
        title: 'Keep a tested price the same everywhere',
        text: 'The price in the ad, on the page and at checkout should match for each visitor. Ask how the app handles product feeds.',
      },
      {
        title: 'Look for a flash of the old page',
        text: 'If the original shows for a moment before the test version, visitors notice and the result is less reliable.',
      },
      {
        title: 'Judge by profit, not clicks',
        text: 'Pick an app that reports revenue and margin per visitor. More orders at a lower price can still earn you less.',
      },
    ],
  },
  'page-builders-and-sections': {
    plural: 'page builder apps',
    one: 'a page builder app',
    does: 'They let you design landing pages, product pages and home pages with blocks your theme does not have.',
    checks: [
      {
        title: 'Build it in your theme first',
        text: 'Current Shopify themes let you add and move sections on almost every page. Try there, and list what is missing before you pay for a builder.',
      },
      {
        title: 'Ask what stays when you leave',
        text: 'Some builders leave your pages working after you uninstall, others take them away or leave code behind. Ask before you move your home page.',
      },
      {
        title: 'Compare the speed',
        text: 'Build one page in the app and the same page in your theme, then run both through PageSpeed Insights on the mobile setting.',
      },
      {
        title: 'Count your pages',
        text: 'Plans often limit how many pages you can publish. A campaign page a month adds up.',
      },
    ],
  },
  'seo-and-speed': {
    plural: 'SEO and speed apps',
    one: 'an SEO or speed app',
    does: 'They edit titles and redirects in bulk, compress images and add data that search engines read.',
    checks: [
      {
        title: 'Know what you already have',
        text: 'Shopify creates the sitemap, sets canonical addresses, resizes images and lets you add redirects. Pay for bulk edits and reports, not for these.',
      },
      {
        title: 'Remove apps before adding one for speed',
        text: 'Scripts from other apps are a common cause of a slow store. Delete the ones you no longer use, then measure again.',
      },
      {
        title: 'Avoid double product data',
        text: 'Your theme and your reviews app may already describe products to Google. Two versions with different prices or ratings cause errors.',
      },
    ],
  },
  'store-design': {
    plural: 'store design apps',
    one: 'a store design app',
    does: 'They add labels, fonts, menus, tabs and booking forms to a theme.',
    checks: [
      {
        title: 'Look in the theme editor first',
        text: 'Badges, tabs, fonts and large menus are built into many themes. A setting costs nothing and loads faster than an app.',
      },
      {
        title: 'Watch small apps add up',
        text: 'Each one brings its own script. Five small design apps can slow a page more than one large app.',
      },
      {
        title: 'Check what it leaves behind',
        text: 'Older apps edit your theme files and leave code there after you remove them. App embeds and app blocks come out cleanly.',
      },
    ],
  },
};

// A handful of apps with the same concerns as the bigger group next to them.
JOBS['social-and-video'] = {
  plural: 'social feed apps',
  one: 'a social feed app',
  does: 'They show an Instagram feed, a lookbook or your social links on the store.',
  checks: JOBS['video-and-ugc']?.checks ?? [],
};

/** Jobs grouped by what the store owner wants to happen. Categories not listed go last. */
export const GOALS: { id: string; title: string; text: string; jobs: string[] }[] = [
  {
    id: 'return',
    title: 'Bring customers back',
    text: 'Reach people again after they leave, with or without an order.',
    jobs: ['email-and-sms', 'loyalty-and-rewards', 'subscriptions', 'wishlist-and-back-in-stock'],
  },
  {
    id: 'decide',
    title: 'Help shoppers decide',
    text: 'Answer the doubts people have on a product page, and help them find the right one.',
    jobs: [
      'reviews',
      'video-and-ugc',
      'product-options-and-sizing',
      'search-and-merchandising',
      'social-and-video',
    ],
  },
  {
    id: 'order',
    title: 'Sell more in each order',
    text: 'Work on the cart: add-ons, bundles, limits and ways to pay.',
    jobs: [
      'upsell-and-bundles',
      'cart-and-checkout',
      'popups-and-social-proof',
      'payments-and-bnpl',
    ],
  },
  {
    id: 'service',
    title: 'Look after orders and visitors',
    text: 'Support, returns, consent and selling abroad.',
    jobs: [
      'chat-and-support',
      'privacy-and-security',
      'shipping-and-returns',
      'currency-and-translation',
    ],
  },
  {
    id: 'traffic',
    title: 'Bring visitors in and measure it',
    text: 'Creators, ads and search, and the tools that show what worked.',
    jobs: [
      'affiliate-and-referral',
      'testing-and-personalization',
      'ads-and-channels',
      'analytics',
      'seo-and-speed',
    ],
  },
  {
    id: 'look',
    title: 'Change how the store looks',
    text: 'For pages and details the theme does not cover.',
    jobs: ['page-builders-and-sections', 'store-design'],
  },
];

/** The jobs on the front of /apps: the ones most stores have to fill. Shown most used first. */
export const MAIN_JOBS = [
  'email-and-sms',
  'reviews',
  'upsell-and-bundles',
  'chat-and-support',
  'loyalty-and-rewards',
  'wishlist-and-back-in-stock',
  'video-and-ugc',
  'subscriptions',
  'shipping-and-returns',
  'search-and-merchandising',
];

/** The job for a category, with a plain fallback for the very small ones. */
export function jobFor(cat: { slug: string; name: string }): Job {
  const label = cat.name.replace(/\s*&\s*/g, ' and ').toLowerCase();
  return (
    JOBS[cat.slug] ?? {
      plural: `${label} apps`,
      one: `an app for ${label}`,
      does: '',
      checks: [],
    }
  );
}

export const sentenceCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The apps shown on the job board, in one deterministic order: the page and the page cache
 * (scripts/ops/rebuild-page-cache.ts) have to ask for the same list.
 */
export const boardSlugs = (
  cats: readonly { slug: string; top_apps: readonly { slug: string }[] }[],
): string[] =>
  [...new Set(cats.flatMap((c) => c.top_apps.slice(0, 3).map((a) => a.slug)))].slice(0, 100).sort();
