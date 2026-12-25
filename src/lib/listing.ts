/**
 * Reads an App Store listing as plain facts: what kind of price it shows, and which concrete
 * things its own feature list names. Used by the compare and alternatives pages.
 *
 * A topic only says "this listing uses these words". A listing that does not name something may
 * still offer it, so pages must say "named in its listing", never "does not have".
 */
export type PriceModel = 'free' | 'install' | 'freemium' | 'limited' | 'paid' | 'unknown';

interface PlanLike {
  name: string;
  price_label: string;
  price_cents: number | null;
  features?: readonly string[];
}

/** Free plans that are only for trying the app out: "Development stores", "Draft Mode". */
const LIMITED_FREE = /\b(dev|development|draft|trial)\b/i;
const isLimited = (p: PlanLike) =>
  LIMITED_FREE.test(p.name) || (p.features ?? []).some((f) => /^\d+-day free trial/i.test(f));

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

/** Most telling first: this is the order pages show them in. */
const TOPICS: ReadonlyArray<readonly [label: string, test: RegExp]> = [
  ['WhatsApp', /whats ?app/i],
  ['SMS', /\bsms\b/i],
  ['push notifications', /push notif|mobile push|sms & push|automated push/i],
  ['pop-ups', /pop-ups and inline|& pop-ups|sales popup/i],
  ['email campaigns', /email and sms platform|email marketing|sms & email|bulk email/i],
  ['referrals', /referral/i],
  ['VIP tiers', /\bvip tier/i],
  ['quizzes', /\bqui[zs]+(es)?\b/i],
  ['loyalty rewards', /loyalty/i],
  ['coupons for reviewers', /coupons? (&|and) referrals|send coupons/i],
  ['questions and answers', /\bq ?& ?a\b/i],
  ['Google Seller Ratings', /google seller rating/i],
  ['TikTok', /tiktok shop|tiktok, (google|walmart)|instagram(,| &) tiktok|from tiktok/i],
  ['Walmart', /walmart/i],
  ['Pinterest', /pinterest/i],
  ['Amazon and Etsy imports', /amazon, etsy/i],
  ['live chat for shoppers', /live chat, sms|unified inbox for email, live chat/i],
  ['voice support', /social and voice/i],
  ['order edits and refunds', /edit orders|order editing|order edits/i],
  ['an AI agent', /ai agent|ai-first customer service|ai sales associate|train your agent/i],
  ['A/B testing', /a\/?\s?b[ -]test/i],
  ['heatmaps', /heatmap/i],
  ['pages built from a prompt', /from a (single )?prompt/i],
  ['blog posts', /blog post/i],
  ['duties and taxes', /duties/i],
  ['international shipping', /shipping services/i],
  ['country redirects', /redirect.*(countr|geoloc|market)|(countr|geoloc).*redirect/i],
  ['full store translation', /translate your (entire )?store/i],
  ['multilingual SEO', /hreflang|multilingual indexing/i],
  ['in-person sales (Shopify POS)', /shopify pos|, b2b and pos/i],
  ['B2B', /\bb2b\b/i],
  ['file uploads by shoppers', /file uploads?/i],
  ['conditional options', /conditional logic/i],
  ['size recommendations', /size recommendation/i],
  ['size charts', /size chart/i],
  ['stock tracking per option', /sku tracking|sku management/i],
  ['build-a-box bundles', /build a box|bundle builder|build their own/i],
  ['volume discounts', /volume (discount|& promo)/i],
  ['free gifts in the cart', /free gift/i],
  ['post-purchase offers', /post-purchase (upsell|offer)/i],
  ['countdown timers', /countdown|date timers/i],
  ['a cart drawer', /cart drawer/i],
  ['multi-level commissions', /multi[- ]level/i],
  ['accessibility tools', /accessibility/i],
  ['an age gate', /age gate/i],
  ['data request handling', /dsar|data requests/i],
  ['legal support', /litigation/i],
  ['shipping protection', /package protection/i],
  ['order tracking', /order tracking|, tracking,/i],
  ['chargeback disputes', /chargeback/i],
  ['return fraud checks', /return fraud/i],
  ['instant exchanges', /instant exchange/i],
  ['preorders', /pre-?orders?/i],
  ['low stock badges', /low[- ]stock/i],
  ['wishlists', /wishlist/i],
  ['Instagram Reels', /instagram reels|\breels\b/i],
  ['Shop app videos', /shop app home|videos in shop app/i],
  ['site speed fixes', /speed booster|image compression, lazy|improve site speed/i],
  ['redirects', /broken links, redirects/i],
  ['visitor recordings', /session record/i],
  ['price tests', /test prices|discounts, prices|prices, content/i],
  ['mobile app building', /branded mobile app/i],
  ['headless storefronts', /hydrogen|headless/i],
  ['appointment deposits', /deposits/i],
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

/**
 * Topics only one of two listings names. Null when either listing has no feature list we could
 * read: then a missing word means nothing.
 */
export function topicGap(
  a: { lines: readonly string[]; readable: boolean },
  b: { lines: readonly string[]; readable: boolean },
): { a: string[]; b: string[] } | null {
  if (!a.readable || !b.readable) return null;
  const inA = new Set(listingTopics(a.lines));
  const inB = new Set(listingTopics(b.lines));
  return {
    a: [...inA].filter((t) => !inB.has(t)),
    b: [...inB].filter((t) => !inA.has(t)),
  };
}
