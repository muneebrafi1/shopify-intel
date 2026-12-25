/**
 * The API inputs guide pages use, shared with scripts/ops/rebuild-page-cache.ts so every call is
 * precomputed under the same key.
 */
/** Every theme with its examples and published features (same call as /themes). */
export const THEMES_INPUT = { evidence: true, facets: false, limit: 100 } as const;

/** Stores shown in the free-theme guide and on the front page. */
export const FREE_THEME_STORES = [
  'cafebinocle.com',
  'patou.com',
  'vollebak.com',
  'everlane.com',
  'plusplususa.com',
  'sophiebillebrahe.com',
  'drinkfussie.com',
  'givemetap.com',
];
/** One recognizable store per group in the industry guide. */
export const INDUSTRY_FACES = {
  clothes: 'taylorstitch.com',
  beauty: 'ranavat.com',
  food: 'graza.com',
  jewelry: 'marrowfine.com',
  home: 'schoolhouseelectric.com',
  gear: 'secretlab.co',
} as const;
/** Three stores on one theme that look nothing alike. */
export const SAME_THEME_STORES = ['patou.com', 'cafebinocle.com', 'plusplususa.com'];
export const FIRST_SCREENS = [
  'taylorstitch.com',
  'vacation.inc',
  'radioflyer.com',
  'terryhoproducts.com',
  'graza.com',
  'artofplay.com',
];
export const FRONT_FREE = ['patou.com', 'vollebak.com', 'cafebinocle.com'];
export const FRONT_HOME = 'taylorstitch.com';

export const storesInput = (domains: readonly string[]) => ({
  domains: [...domains],
  limit: 60,
  facets: false,
});

/** The product page read closely, and others whose buy box is shown. */
export const READ_CLOSELY = 'everlane.com';
export const BUY_BOXES = [
  'misen.com',
  'hiutdenim.co.uk',
  'tecovas.com',
  'awaytravel.com',
  'kiyohome.com',
  'harrys.com',
];
export const HOME_ANATOMY = { page_type: 'home', device: 'desktop', examples: 3 } as const;
export const PRODUCT_ANATOMY = {
  page_type: 'product' as const,
  device: 'desktop' as const,
  examples: 7,
  prefer: [READ_CLOSELY, ...BUY_BOXES],
};
export const FRONT_BUY_BOX = {
  store: READ_CLOSELY,
  type: 'buy-box',
  device: 'desktop',
  limit: 1,
  facets: false,
} as const;

/** Everything above as [method, input], for the cache script. */
export const GUIDE_CALLS: readonly [string, Record<string, unknown>][] = [
  ['listIndustryStacks', {}],
  ['listThemes', THEMES_INPUT],
  ['getPageAnatomy', HOME_ANATOMY],
  ['getPageAnatomy', PRODUCT_ANATOMY],
  ['listSections', FRONT_BUY_BOX],
  ['listStores', { scope: 'curated', limit: 1 }],
  ['listStores', storesInput(FREE_THEME_STORES)],
  ['listStores', storesInput(Object.values(INDUSTRY_FACES))],
  ['listStores', storesInput(SAME_THEME_STORES)],
  ['listStores', storesInput(FIRST_SCREENS)],
  ['listStores', storesInput([...FRONT_FREE, FRONT_HOME])],
];
