/**
 * The live data behind the static pages, as exact API inputs. The pages call these and
 * scripts/ops/rebuild-page-cache.ts precomputes them, so both always ask for the same thing.
 */

/** About opens with stores that look nothing alike and run the same theme. */
export const SAME_THEME = {
  theme: 'dawn',
  stores: [
    { domain: 'cafebinocle.com', sells: 'A coffee roaster' },
    { domain: 'plusplususa.com', sells: 'A toy maker' },
    { domain: 'patou.com', sells: 'A fashion house' },
    { domain: 'sophiebillebrahe.com', sells: 'A jeweller' },
  ],
};
export const sameThemeInput = { slugs: [SAME_THEME.theme], facets: false };
export const sameThemeStoresInput = {
  domains: SAME_THEME.stores.map((s) => s.domain),
  facets: false,
};

/** The developers page prints real answers and links examples that exist. */
export const devInsightsInput = { category: 'jewelry', per_job: 1 };
export const devSectionInput = { type: 'hero' as const, limit: 1, facets: false };
export const devPairInput = { limit: 1 };

/** Every call above. The store pages used as examples are precomputed with all the others. */
export const STATIC_CALLS: [method: string, input: Record<string, unknown>][] = [
  ['listThemes', sameThemeInput],
  ['listStores', sameThemeStoresInput],
  ['getInsights', devInsightsInput],
  ['listSections', devSectionInput],
  ['listComparisons', devPairInput],
];
