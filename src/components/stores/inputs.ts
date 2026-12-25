/**
 * The API inputs the stores pages use on every visit. scripts/ops/rebuild-page-cache.ts imports
 * this file to store the answers ahead of time under the same keys, so keep it free of imports
 * and change an input here, never in a page.
 */

/** A store with a clear first screen for each industry, looked at by hand (first one captured wins). */
export const LEADS: Record<string, string[]> = {
  apparel: ['patou.com', 'buckmason.com'],
  'home-and-garden': ['heathceramics.com', 'goodeeworld.com'],
  'food-and-drink': ['mayatea.com', 'graza.com'],
  beauty: ['ranavat.com', 'kjaerweis.com'],
  jewelry: ['marrowfine.com', 'anitako.com'],
  'bags-and-accessories': ['bennettwinch.com', 'sunglasscurator.com'],
  'health-and-wellness': ['moonjuice.com', 'hatchsleep.com'],
  'sports-and-outdoors': ['givemetap.com', 'repfitness.com'],
  'kids-and-baby': ['kytebaby.com', 'donsje.com'],
  footwear: ['duckfeetusa.com', 'superga.com'],
  'toys-and-hobbies': ['us.grimms.eu', 'artofplay.com'],
  pets: ['thefoggydog.com', 'wagwear.com'],
  activewear: ['vuori.com', 'pasnormalstudios.com'],
  electronics: ['keychron.com', 'twinkly.com'],
};
/** One listStores call for all of them (the page cache asks for the same list). */
export const INDUSTRY_LEADS = {
  domains: Object.values(LEADS).flat(),
  limit: 60,
  facets: false,
};

/** The stores on a hub, page by page: /stores/category/<slug> adds `category` (and a cursor). */
export const INDUSTRY_PAGE = {
  scope: 'curated' as const,
  sort: 'best' as const,
  limit: 48,
  facets: false,
};

/** The stores that fill up a short "stores like this" row; add `theme` or `category`. */
export const SIMILAR_POOL = {
  scope: 'curated' as const,
  sort: 'best' as const,
  limit: 24,
  facets: false,
};

/** Listing facts for every app on a store, in the order the store lists them. */
export const stackInput = (detail: {
  apps: { groups: readonly { apps: readonly { slug: string }[] }[] };
}) => ({
  slugs: detail.apps.groups.flatMap((g) => g.apps.map((a) => a.slug)),
  limit: 100,
  facets: false,
});
