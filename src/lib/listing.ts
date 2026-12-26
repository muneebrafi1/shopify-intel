/**
 * Reads an App Store listing as plain facts: what kind of price it shows, and which concrete
 * things its own feature list names. Used by the compare and alternatives pages.
 *
 * A topic only says "this listing uses these words". A listing that does not name something may
 * still offer it, so pages must say "named in its listing", never "does not have".
 */
/** What pages say when a listing shows no price, or no rating. One wording everywhere. */
export const PRICE_UNKNOWN = 'Price not listed';
export const RATING_UNKNOWN = 'Rating not listed';

export type PriceModel = 'free' | 'install' | 'freemium' | 'limited' | 'paid' | 'unknown';

interface PlanLike {
  name: string;
  price_label: string;
  price_cents: number | null;
  trial_days?: number | null;
}

// ---------------------------------------------------------------------------------------------
// Feature lines
// ---------------------------------------------------------------------------------------------
/** Where a plan ends and the listing page goes on: small print, then the reviews block. */
const PAGE_GOES_ON =
  /^(all charges are billed|see all pricing options|see usage prices|overall rating$|counts per rating level$)/i;
/** Lines that point at the listing page, promise "more" or advertise, and say nothing of the plan. */
const NOT_A_FEATURE = [
  /^</,
  /^built for shopify$/i,
  /^(&|\+)? ?(and )?more$/i,
  /^plus$/i,
  /\b(link below|see all pricing options)\b/i,
  /^additional charges may apply/i,
  /^ping us\b/i,
];
/** A whole line in brackets is an advert: "[3 APPS IN ONE PLACE FOR FREE]". */
const ADVERT = /^\[.*\]$/;
/** A sale that ends: "Gear up for BFCM - 2 months for $2.70/mo". */
const SEASONAL = /\bbfcm\b/i;
const TRIAL = /^(\d+)[- ]days?( free)? trial$/i;
const FREE = /^free( forever)?$/i;
const ONLY_A_PRICE =
  /^(?:(?:starts|starting) (?:at|from) |from )?\$([\d,.]+)(?: ?\/ ?(?:month|mo))?$/i;

/** One feature line without the marks around it. Null when nothing is left to read. */
function featureLine(raw: string): string | null {
  const line = raw
    .replace(/<[^>]*>/g, '')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/(?![©®™])[\p{Extended_Pictographic}\p{Regional_Indicator}✓★↓‖]/gu, '')
    .replace(/\s*、\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
  if (ADVERT.test(line)) return null;
  const text = line
    .replace(/^\[new[^\]]*\]\s*/i, '')
    .replace(/^\*+\s*|^[-+•·–—&]\s+/, '')
    .replace(/[\s*]+$/, '')
    // "Everything in Growth, plus:", "FREE+", "All Pro features +": the list goes on without it.
    .replace(/^([a-z]+)( ?\+| plus:)$/i, 'Everything in $1')
    .replace(/, (plus|and)[\s:;.…]*$|(?<!\b(?:in|on)) (plus|and)(:|;|\.{2,}|…)$/i, '')
    .replace(/^(everything in .+) plus$/i, '$1')
    .replace(/(\s(and\s)?\+|[\s:;,])+$/, '');
  if (!/\p{L}/u.test(text) || NOT_A_FEATURE.some((re) => re.test(text))) return null;
  return text;
}

function tidy(lines: readonly string[], keep: (line: string) => boolean = () => true): string[] {
  const seen = new Set<string>();
  return lines.flatMap((raw) => {
    const line = featureLine(raw);
    if (!line || seen.has(line.toLowerCase()) || !keep(line)) return [];
    seen.add(line.toLowerCase());
    return [line];
  });
}

/** The lines of a listing's own feature list, without markup, bullets and "[NEW]" labels. */
export const listingFeatures = (lines: readonly string[]): string[] => tidy(lines);

/**
 * What a plan includes. The stored lines run on into the listing page ("See all pricing options",
 * "Reviews", "(10,116)") and repeat the plan's own price and trial, which pages show beside it.
 */
export function planFeatures(
  lines: readonly string[],
  plan: { price_cents: number | null; trial_days: number | null },
): string[] {
  const end = lines.findIndex((l) => PAGE_GOES_ON.test(l.trim()));
  return tidy(end < 0 ? lines : lines.slice(0, end), (line) => {
    const trial = TRIAL.exec(line);
    if (trial) return Number(trial[1]) !== plan.trial_days;
    if (SEASONAL.test(line)) return false;
    if (FREE.test(line)) return plan.price_cents !== 0;
    const price = ONLY_A_PRICE.exec(line);
    return !price || Math.round(Number(price[1]!.replace(/,/g, '')) * 100) !== plan.price_cents;
  });
}

// ---------------------------------------------------------------------------------------------
// Price
// ---------------------------------------------------------------------------------------------
/** Free plans that are only for trying the app out: "Development stores", "Draft Mode". */
const LIMITED_FREE = /\b(dev|develop\w*|draft|partner|trial)\b/i;
const isLimited = (p: PlanLike) => LIMITED_FREE.test(p.name) || !!p.trial_days;

/**
 * free: nothing to pay is listed. install: only "Free to install", so charges may come outside
 * the listing. freemium: a usable free plan and paid plans. limited: the free plan is for
 * development stores, drafts or a trial. paid: no free plan. unknown: the listing shows no price.
 */
export function priceModel(app: {
  free_plan: boolean | null;
  from_cents: number | null;
  plans: readonly PlanLike[];
}): PriceModel {
  const paid = app.from_cents !== null && app.from_cents > 0;
  if (!app.free_plan) return paid ? 'paid' : 'unknown';
  if (!paid) {
    return app.plans.some((p) => /free to install/i.test(`${p.name} ${p.price_label}`))
      ? 'install'
      : 'free';
  }
  const free = app.plans.filter((p) => p.price_cents === 0 || /^free/i.test(p.price_label));
  return free.length > 0 && free.every(isLimited) ? 'limited' : 'freemium';
}

// ---------------------------------------------------------------------------------------------
// Topics
// ---------------------------------------------------------------------------------------------
/**
 * Things a listing can name, most telling first: the order pages show them in. A label completes
 * "if you want ...". The tests are wide on purpose: "only X names this" is wrong as soon as Y uses
 * another word for the same thing, and saying nothing is better than that. `hint` is wider still:
 * enough not to call the topic missing, not to claim it.
 */
const TOPICS: ReadonlyArray<readonly [label: string, test: RegExp, hint?: RegExp]> = [
  ['WhatsApp messages', /whats ?app/i],
  ['SMS messages', /\bsms\b/i],
  ['push notifications', /push notif|mobile push|sms & push|automated push/i],
  ['spin-to-win popups', /spin[- ]?(to|the)[- ]?(win|wheel)|lucky wheel/i],
  ['popups on your store', /^(?!customize pop).*\bpop-?ups?\b/i],
  ['email campaigns', /email and sms platform|email (marketing|campaign)|sms & email|bulk email/i],
  ['a referral program', /referral/i],
  ['VIP tiers', /\bvip\b/i],
  ['product quizzes', /\bqui[zs]+(es)?\b/i],
  ['loyalty rewards', /loyalty/i],
  [
    'coupons for reviewers',
    /coupons? (&|and) referrals|send coupons|discounts? for (photo )?reviews|review rewards/i,
  ],
  ['questions and answers', /\bq ?& ?a\b/i],
  ['Google Seller Ratings', /google seller rating/i],
  ['reviews sorted by AI', /smart sorting/i],
  ['a connection to TikTok', /tik ?tok/i],
  ['a connection to Walmart', /walmart/i],
  ['a connection to Pinterest', /pinterest/i],
  ['imports from Amazon and Etsy', /amazon, etsy|etsy, amazon/i],
  [
    'live chat for shoppers',
    /^(?!.*(24\/\d|support|priority)).*live chat|\bchat with (customers|shoppers|visitors)/i,
    /\bchats?\b/i,
  ],
  ['voice calls in the same inbox', /social and voice/i],
  ['order edits and refunds', /edit orders|order editing|order edits|cancel order/i],
  [
    'an AI agent',
    /\bai (sales |support )?agent|ai-first customer service|ai sales associate|ai chat ?bot/i,
  ],
  ['A/B testing', /\ba\/?b(\/n)?( offer| price| page)?[ -]test|split[ -]test|multivariate test/i],
  ['heatmaps of clicks', /heatmap/i],
  ['pages built from a prompt', /from a (single )?prompt|inside your ai chat/i],
  [
    'a way to run it from an AI chat',
    /\b(use|works?|ask|inside)\b.*\b(chatgpt|claude)\b|\bmcp\b|inside your ai chat/i,
  ],
  ['blog post pages', /blog post/i],
  ['help with duties and taxes', /duties/i],
  ['international shipping', /shipping services/i],
  ['country redirects', /redirect.*(countr|geoloc|market)|(countr|geoloc).*redirect/i],
  ['full store translation', /translate your (entire )?store/i],
  ['multilingual SEO', /hreflang|multilingual indexing/i],
  ['in-person sales (Shopify POS)', /\bpos\b|point of sale/i],
  ['B2B selling', /\bb2b\b|wholesale/i],
  ['file uploads by shoppers', /file uploads?/i],
  ['conditional options', /conditional logic/i],
  ['size recommendations', /size recommendation|find my size|size finder|fit finder/i],
  ['size charts', /size chart/i],
  ['stock tracking per option', /sku tracking|sku management/i],
  ['build-a-box bundles', /build[- ]a[- ]box|bundle builder|build their own/i],
  [
    'volume discounts',
    /volume (discount|& promo)|quantity (break|discount)|tiered (pricing|discount)/i,
  ],
  ['free gifts in the cart', /free gift/i],
  ['post-purchase offers', /post-? ?purchase (upsell|offer)/i],
  ['countdown timers', /countdown|date timers/i],
  ['a cart drawer', /cart drawer|slide(-out)? cart|side cart/i],
  ['multi-level commissions', /multi[- ]level(?! menu)/i],
  ['accessibility tools', /accessibility/i],
  ['an age gate', /age gate|age verif/i],
  ['data request handling', /dsar|data requests/i],
  ['legal support', /litigation|lawsuit/i],
  ['real-time monitoring', /(real-time|live)( accessibility)? monitoring/i],
  ['shipping protection', /(package|shipping|delivery) protection/i],
  ['order tracking', /order tracking|, tracking,|with tracking\b/i],
  ['chargeback disputes', /chargeback/i],
  ['return fraud checks', /return fraud|fraud prevention/i],
  ['instant exchanges', /instant exchange|shop now exchange/i],
  ['photos and video with a return request', /image & video upload/i],
  ['store credit', /store credit/i],
  ['login without a password', /passwordless/i],
  ['a move to it done for you', /we move your|zero-downtime migration/i],
  ['preorder buttons', /pre-?orders?/i],
  ['low stock badges', /low[- ]stock/i],
  ['wishlists for shoppers', /wishlist/i],
  ['Instagram Reels', /\breels\b/i],
  ['Shop app videos', /shop app home|videos in shop app/i],
  ['site speed fixes', /speed booster|image compression, lazy|improve site speed/i],
  ['redirects for broken links', /broken links, redirects/i],
  ['visitor recordings', /session (record|replay)/i],
  ['price tests', /test prices|discounts, prices|prices, content/i],
  ['mobile app building', /branded mobile app/i],
  ['headless storefronts', /hydrogen|headless/i],
  ['appointment deposits', /deposits/i],
  ['a dedicated manager', /dedicated .*manager/i],
  ['review requests by QR code', /qr codes?/i],
  ['24/7 support', /24[/-]7.*\b(support|help|chat)\b|\b(support|chat)\b.*24[/-]7/i],
];

/** Everything the listing says about its features, in one string per line. */
export function listingLines(app: {
  tagline: string | null;
  features: readonly string[];
  plans: ReadonlyArray<{ features: readonly string[] }>;
}): string[] {
  return [app.tagline ?? '', ...app.features, ...app.plans.flatMap((p) => p.features)].filter(
    Boolean,
  );
}

export const listingTopics = (lines: readonly string[]): string[] =>
  TOPICS.filter(([, re]) => lines.some((l) => re.test(l))).map(([label]) => label);

/** The shortest full line that names a topic, as the listing puts it. */
export function topicLine(lines: readonly string[], topic: string): string | null {
  const re = TOPICS.find(([label]) => label === topic)?.[1];
  const found = lines.filter((l) => re?.test(l)).sort((p, q) => p.length - q.length);
  return found.find((l) => l.length >= 20) ?? found[0] ?? null;
}

interface Listing {
  lines: readonly string[];
  /** Names it lists under "works with": enough not to call a topic missing, not to claim it. */
  worksWith?: readonly string[];
  readable: boolean;
}
/**
 * Topics only one of two listings names. Null when either listing has no feature list we could
 * read: then a missing word means nothing.
 */
export function topicGap(a: Listing, b: Listing): { a: string[]; b: string[] } | null {
  if (!a.readable || !b.readable) return null;
  const only = (x: Listing, y: Listing) => {
    const theirs = [...y.lines, ...(y.worksWith ?? [])];
    return TOPICS.filter(
      ([, re, hint]) =>
        x.lines.some((l) => re.test(l)) && !theirs.some((l) => re.test(l) || hint?.test(l)),
    ).map(([label]) => label);
  };
  return { a: only(a, b), b: only(b, a) };
}

// ---------------------------------------------------------------------------------------------
// How far a free plan goes
// ---------------------------------------------------------------------------------------------
const CAP =
  /\b(up ?to|only|max(imum)?|limited to)\b|\d[\d,]*\s*(free\s)?(monthly\s)?(orders?|emails?|contacts?|responses|submissions|notifications?)\b|(\/|per|a)\s?mo(nth)?\b|\blifetime\b/i;
/** The line that caps a plan ("Up to 250 active profiles"), else the one that says unlimited. */
export const planLimit = (features: readonly string[]): string | null =>
  features.find((f) => CAP.test(f)) ?? features.find((f) => /\bunlimited\b/i.test(f)) ?? null;

/** What plans count, under one name per kind: contacts are also called profiles and people. */
const COUNTED: ReadonlyArray<readonly [unit: string, words: string]> = [
  ['orders', 'orders?'],
  ['emails', 'emails?'],
  ['contacts', 'contacts?|profiles?|people|subscribers?'],
  ['pages', 'pages?'],
  ['views', 'page ?views?|views?'],
  ['visitors', 'visitors?|visits?|sessions?'],
  ['products', 'products?'],
];
/** The numbers in a plan's lines by what they count: { orders: 500 }. */
export function planCounts(features: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of features)
    for (const [unit, words] of COUNTED) {
      const m = new RegExp(
        `(\\d[\\d,]*)(k)? (?:(?:free|monthly|active|published|site|website) )*(?:${words})\\b`,
        'i',
      ).exec(f);
      if (m && !out.has(unit)) out.set(unit, Number(m[1]!.replace(/,/g, '')) * (m[2] ? 1000 : 1));
    }
  return out;
}
