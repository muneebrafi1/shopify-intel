/**
 * The API inputs of /data, its files and /llms-full.txt. scripts/ops/rebuild-page-cache.ts stores
 * the answers ahead of time under the same keys, so keep this file free of imports.
 */
/** Every app a job is counted for (the most the API returns per job). */
export const APP_USE = { per_job: 12 } as const;
export const THEME_USE = { sort: 'usage', limit: 48 } as const;
/** The page types we capture on every store; the cart needs a visitor to add something. */
export const ORDER_PAGES = ['home', 'collection', 'product'] as const;
export const ORDER_DEVICES = ['desktop', 'mobile'] as const;
export const sectionOrder = (
  page_type: (typeof ORDER_PAGES)[number],
  device: (typeof ORDER_DEVICES)[number],
) => ({ page_type, device });

/** Everything above as [method, input], for the cache script. */
export const DATA_CALLS: readonly [string, Record<string, unknown>][] = [
  ['getInsights', APP_USE],
  ['listThemes', THEME_USE],
  ['listIndustryStacks', {}],
  ...ORDER_PAGES.flatMap((page) =>
    ORDER_DEVICES.map((device): [string, Record<string, unknown>] => [
      'getPageAnatomy',
      sectionOrder(page, device),
    ]),
  ),
];
