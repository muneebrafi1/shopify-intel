/**
 * The API inputs /stack-planner uses on every visit. scripts/ops/rebuild-page-cache.ts imports this
 * file to store the answers ahead of time under the same keys, so keep it free of imports.
 */

/** getInsights: twelve apps per job with their listed plans; add `category` for one industry. */
export const PLANNER_INSIGHTS = { per_job: 12, plans: true };
/** listComparisons: every pair of apps with a page (the list other pages already ask for). */
export const PLANNER_PAIRS = { kind: 'app' as const, limit: 200 };
/** listStores: the stores to start from; add `category` for one industry (as SIMILAR_POOL does). */
export const PLANNER_STORES = {
  scope: 'curated' as const,
  sort: 'best' as const,
  limit: 24,
  facets: false,
};
