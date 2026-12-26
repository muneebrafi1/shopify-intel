/**
 * The API inputs of the industry pages and of /apps/<app>/stores. scripts/ops/rebuild-page-cache.ts
 * imports this file to store the answers ahead of time under the same keys, so keep it free of
 * imports and change an input here, never in a page.
 */

/** Every theme with what the stores of one industry do with it. */
export const tradeThemesInput = (category: string) => ({ category, limit: 100, facets: false });

/** Listing facts of the three most used apps for each job an industry fills. */
export const tradeAppsInput = (
  jobs: readonly { apps: readonly { app: { slug: string } }[] }[],
) => ({
  slugs: [...new Set(jobs.flatMap((j) => j.apps.slice(0, 3).map((a) => a.app.slug)))].slice(0, 100),
  limit: 100,
  facets: false,
});

/** Stores on one page of /apps/<app>/stores: rows of two and three both fill, and a phone still ends. */
export const APP_STORES_PAGE = 24;
export const appStoresInput = (app: string) => ({
  app,
  scope: 'curated' as const,
  sort: 'best' as const,
  limit: APP_STORES_PAGE,
  facets: false,
});
