/**
 * The price steps of /themes and /theme-finder, one list so both pages ask the same question.
 * They follow the prices themes really have (most paid ones cost $400 to $420): each step lets
 * more themes in than the one before, and the last still leaves some out. A unit test checks that
 * against the data (tests/unit/theme-budget.test.ts).
 */
export const MAX_PRICES = ['350', '400', '450'] as const;
export type MaxPrice = (typeof MAX_PRICES)[number];

export const isMaxPrice = (value: string | null | undefined): value is MaxPrice =>
  (MAX_PRICES as readonly string[]).includes(value ?? '');

/** "up to $400" */
export const upTo = (max: MaxPrice): string => `up to $${max}`;
export const upToLabel = (max: MaxPrice): string => `Up to $${max}`;

/** Free themes are within every budget; a theme without a known price is within none. */
export const withinPrice = (cents: number | null, max: MaxPrice): boolean =>
  cents !== null && cents <= Number(max) * 100;
