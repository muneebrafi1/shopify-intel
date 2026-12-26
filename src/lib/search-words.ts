/**
 * Words people type that are not in the names of what they look for: "jewellery" for the Jewelry
 * stores, "shoes" for Footwear, "colour" for color. Static, so the search index does not hold any
 * of it (see src/server/repo/search.ts).
 */

export interface IndustryWords {
  slug: string;
  name: string;
  /** The word its stores are indexed under: "shoes" also finds every Footwear store. */
  indexed: string;
  /** Other words for the whole industry, American and British. */
  same: string;
  /** What such stores sell: leads to the industry, but not every store in it sells these. */
  sells: string;
}

export const INDUSTRY_WORDS: readonly IndustryWords[] = [
  {
    slug: 'activewear',
    name: 'Activewear',
    indexed: 'activewear',
    same: 'activewear sportswear gymwear athleisure',
    sells: 'gym yoga running workout leggings fitness',
  },
  {
    slug: 'apparel',
    name: 'Apparel',
    indexed: 'apparel',
    same: 'apparel clothing clothes fashion garments',
    sells:
      'dress dresses shirts tshirts tees jeans denim trousers pants jackets coats knitwear sweaters jumpers hoodies lingerie underwear bras swimwear bikini streetwear menswear womenswear socks hats suits skirts',
  },
  {
    slug: 'bags-and-accessories',
    name: 'Bags & accessories',
    indexed: 'bags',
    same: 'bags accessories',
    sells:
      'handbags purses backpacks luggage suitcases wallets belts sunglasses eyewear glasses totes umbrellas watches',
  },
  {
    slug: 'beauty',
    name: 'Beauty',
    indexed: 'beauty',
    same: 'beauty cosmetics',
    sells:
      'makeup skincare skin haircare hair perfumes fragrances nails lipstick grooming shaving beards sunscreen soap',
  },
  {
    slug: 'electronics',
    name: 'Electronics',
    indexed: 'electronics',
    same: 'electronics gadgets tech technology',
    sells: 'headphones audio speakers phones chargers cameras keyboards computers laptops gaming',
  },
  {
    slug: 'food-and-drink',
    name: 'Food & drink',
    indexed: 'food',
    same: 'food drinks beverages groceries grocery',
    sells:
      'coffee tea snacks wine beer spirits alcohol chocolate candy sweets sauces spices bakery meat water',
  },
  {
    slug: 'footwear',
    name: 'Footwear',
    indexed: 'footwear',
    same: 'footwear shoes',
    sells: 'sneakers trainers boots sandals slippers heels',
  },
  {
    slug: 'health-and-wellness',
    name: 'Health & wellness',
    indexed: 'wellness',
    same: 'health wellness wellbeing',
    sells: 'supplements vitamins protein nutrition sleep cbd',
  },
  {
    slug: 'home-and-garden',
    name: 'Home & garden',
    indexed: 'garden',
    same: 'home garden homeware homewares',
    sells:
      'furniture furnishings decor bedding mattresses mattress kitchen kitchenware cookware rugs lighting lamps plants candles towels sofas tableware',
  },
  {
    slug: 'jewelry',
    name: 'Jewelry',
    indexed: 'jewelry',
    same: 'jewelry jewellery jewelery jewelers jewellers',
    sells: 'rings necklaces earrings bracelets watches diamonds gold silver engagement',
  },
  {
    slug: 'kids-and-baby',
    name: 'Kids & baby',
    indexed: 'kids',
    same: 'kids baby babies children childrens',
    sells: 'infants toddlers strollers prams nursery diapers nappies maternity',
  },
  {
    slug: 'pets',
    name: 'Pets',
    indexed: 'pets',
    same: 'pets',
    sells: 'dogs cats puppies puppy kittens leashes collars',
  },
  {
    slug: 'sports-and-outdoors',
    name: 'Sports & outdoors',
    indexed: 'sports',
    same: 'sports outdoors sporting',
    sells:
      'bikes cycling camping hiking golf fishing surfing skiing snowboards climbing hunting fitness football soccer tennis',
  },
  {
    slug: 'toys-and-hobbies',
    name: 'Toys & hobbies',
    indexed: 'toys',
    same: 'toys hobbies games',
    sells: 'puzzles crafts knitting yarn books music instruments art collectibles cards stationery',
  },
];

/** British spellings and everyday words, and the word our pages use for the same thing. */
const SAME_WORD: Record<string, string> = {
  basket: 'cart',
  trolley: 'cart',
  catalogue: 'catalog',
  colour: 'color',
  colours: 'color',
  customisation: 'customization',
  delivery: 'shipping',
  favourites: 'wishlist',
  favorites: 'wishlist',
  optimisation: 'optimization',
  personalisation: 'personalization',
  popups: 'popup',
};

/** Words that say what kind of page someone wants, not what it is about. */
const FILLER = new Set(
  `a an and any app apps are be best brand brands buy by can compare do does ecommerce example
   examples find for free good great how i in is it like list me my of on online or real shop
   shopify shops site sites store stores that the their theme themes this to top use used uses
   using website websites what which who with you your alternative alternatives plugin plugins`
    .split(/\s+/)
    .filter(Boolean),
);

export const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** The words of a query that carry its meaning: "best clothing stores" → ["clothing"]. */
export const topicWords = (text: string): string[] => wordsOf(text).filter((w) => !FILLER.has(w));

/** Singular enough to compare: rings/ring, accessories/accessory. */
const stem = (w: string) => {
  if (w.length <= 3 || w.endsWith('ss')) return w;
  return w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.endsWith('s') ? w.slice(0, -1) : w;
};
const stems = new Map(
  INDUSTRY_WORDS.map((i) => [
    i.slug,
    { same: wordsOf(i.same).map(stem), sells: wordsOf(i.sells).map(stem) },
  ]),
);

/** 3 another word for the industry, 2 something it sells, 1 the start of either, 0 no match. */
function fit(slug: string, word: string): number {
  const known = stems.get(slug)!;
  const w = stem(word);
  if (known.same.includes(w)) return 3;
  if (known.sells.includes(w)) return 2;
  const starts = (list: string[], from: number) =>
    word.length >= from && list.some((k) => k.startsWith(word));
  return starts(known.same, 3) || starts(known.sells, 4) ? 1 : 0;
}
/** "make up" and "t-shirts" are one word in the lists above. */
const joined = (text: string) =>
  text.replace(/\b(make|skin|hair|home|t)[\s-]+(up|care|wares?|shirts?)\b/gi, '$1$2');

export interface IndustryMatch {
  slug: string;
  name: string;
  /** The query is made of whole words we know for it, not the start of one. */
  exact: boolean;
}

/**
 * The industries a query is about, the best first. Every word has to belong to one of them, so
 * "dog food" finds two and "Gold Rush" (a store) finds none.
 */
export function matchIndustries(query: string): IndustryMatch[] {
  const words = topicWords(joined(query));
  if (words.length === 0 || words.length > 4) return [];
  const found = INDUSTRY_WORDS.map((i) => {
    const fits = words.map((w) => fit(i.slug, w));
    return { i, fits, score: fits.reduce((a, b) => a + b, 0) };
  }).filter((x) => x.score > 0);
  const best = words.map((_, n) => Math.max(0, ...found.map((x) => x.fits[n]!)));
  if (best.includes(0)) return [];
  const all = found.filter((x) => x.fits.every((f) => f > 0));
  // What a query opens with is what it is about: dogs before food in "dog food".
  const first = (x: { fits: number[] }) => (all.length > 0 ? 0 : x.fits[0]!);
  return (all.length > 0 ? all : found)
    .filter((x) => x.fits.some((f, n) => f === best[n]))
    .sort((a, b) => first(b) - first(a) || b.score - a.score)
    .slice(0, 3)
    .map(({ i, fits }) => ({
      slug: i.slug,
      name: i.name,
      exact: fits.every((f) => f === 0 || f >= 2),
    }));
}

/** The word all stores of an industry are indexed under. */
export const industryWord = (slug: string): string =>
  INDUSTRY_WORDS.find((i) => i.slug === slug)?.indexed ?? slug;

/** Another word to look for in the index next to a typed one, or null. */
export function indexedWord(word: string): string | null {
  const w = stem(word);
  const industry = INDUSTRY_WORDS.find((i) => stems.get(i.slug)!.same.includes(w));
  const other = industry?.indexed ?? SAME_WORD[word] ?? null;
  return other && !other.startsWith(word) ? other : null;
}

/** Too general to be an app or theme name on their own, when guessing a pair from "x y". */
const GENERIC = new Set([
  ...FILLER,
  ...`accounts affiliate ai analytics back badges bar bold box bundle bundles cart chat checkout
     collection color customer discount easy email essential facebook feed filter filters forms
     free gift google hero image images in instagram language loyalty marketing menu options order
     page pay photo popup popups popular post pre product products referral returns reviews review
     rewards sale sales search section sections seo shipping size sms social speed stock
     subscription subscriptions support swatch text tiktok tracking translate trust upsell upsells
     variant video videos whatsapp wishlist`.split(/\s+/),
]);
/** True when no word of `text` could be a name. */
export const isGeneric = (text: string): boolean =>
  wordsOf(text).every((w) => GENERIC.has(w) || INDUSTRY_WORDS.some((i) => fit(i.slug, w) >= 2));

export const squash = (text: string): string => wordsOf(text).join('');

const ABOUT_SECTIONS = new Set(
  'section sections block blocks example examples design designs idea ideas inspiration layout'.split(
    ' ',
  ),
);
/**
 * The part of a page a query names: "hero section examples" → "hero", "buybox" → "buybox".
 * `asked`: it says outright that it is about a section.
 */
export function readSection(query: string): { rest: string; asked: boolean } {
  const words = wordsOf(query).filter((w) => w !== 'shopify' && w !== 'store');
  const rest = words.filter((w) => !ABOUT_SECTIONS.has(w));
  return { rest: rest.join(' '), asked: rest.length > 0 && rest.length < words.length };
}
/** "Buy box" for "buybox", "FAQ" for "faqs". */
export const sameName = (a: string, b: string): boolean => {
  const [x, y] = [stem(squash(a)), stem(squash(b))];
  return (
    x !== '' && (x === y || (x.endsWith('e') ? x : `${x}e`) === (y.endsWith('e') ? y : `${y}e`))
  );
};

export interface PairQuery {
  /** Ways to read the query as two names. */
  splits: Array<readonly [string, string]>;
  /** They wrote "vs" or "or", so the start of a name is enough. */
  asked: boolean;
  /** "klaviyo vs": the first name, with the second still to come. */
  open: string | null;
}

const VERSUS = /\s+(?:vs\.?|versus|or|against|compared (?:to|with))\s+/i;
const JOINED = /\s+(?:and|with|to)\s+|\s*[&/,|+]\s*/i;

/** "judge.me vs loox", "compare klaviyo and omnisend", "klaviyo omnisend" → two names. */
export function readPair(query: string): PairQuery | null {
  const compare = /^(?:compare|difference between)\s+/i;
  const q = query
    .trim()
    .replace(compare, '')
    .replace(/[?!.]+$/, '');
  const open = /^(.{2,60}?)\s+(?:vs\.?|versus)$/i.exec(q);
  if (open) return { splits: [], asked: true, open: open[1]! };
  for (const between of [VERSUS, JOINED]) {
    const sides = q
      .split(between)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sides.length === 2)
      return {
        splits: [[sides[0]!, sides[1]!]],
        asked: between === VERSUS || compare.test(query.trim()),
        open: null,
      };
    if (sides.length > 2) return null;
  }
  const parts = q.split(/\s+/).filter(Boolean);
  if (parts.length < 2 || parts.length > 6) return null;
  const splits = parts
    .slice(1)
    .map((_, i) => [parts.slice(0, i + 1).join(' '), parts.slice(i + 1).join(' ')] as const);
  return { splits, asked: false, open: null };
}
