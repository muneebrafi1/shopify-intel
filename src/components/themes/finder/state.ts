/**
 * URL state of the theme finder. Everything is a link, so it works without JavaScript and any
 * answer can be shared:
 *   /theme-finder?sells=jewelry&budget=free|350|400|450&needs=sticky-cart,quick-view&screens=mobile
 */
import type { Device } from '~/lib/taxonomy';
import type { ThemeListItem } from '~/server/api/v1/types';
import { MAX_PRICES, isMaxPrice, upToLabel, withinPrice, type MaxPrice } from '../budget';

export type Budget = 'free' | MaxPrice;
export const BUDGETS: ReadonlyArray<{ value: Budget | undefined; label: string }> = [
  { value: undefined, label: 'Any price' },
  { value: 'free', label: 'Free' },
  ...MAX_PRICES.map((value) => ({ value, label: upToLabel(value) })),
];

/**
 * Features worth asking for: theme makers publish them on the Theme Store, some themes have them
 * and others do not. `item` is the published name,
 * `phrase` how a sentence puts it ("with a sticky cart button built in").
 */
export const NEEDS = [
  {
    slug: 'sticky-cart',
    label: 'Sticky cart button',
    item: 'Sticky cart',
    phrase: 'a sticky cart button',
  },
  { slug: 'quick-view', label: 'Quick view', item: 'Quick view', phrase: 'quick view' },
  { slug: 'size-chart', label: 'Size chart', item: 'Size chart', phrase: 'a size chart' },
  {
    slug: 'countdown',
    label: 'Countdown timer',
    item: 'Countdown timer',
    phrase: 'a countdown timer',
  },
  {
    slug: 'back-in-stock',
    label: 'Back in stock alert',
    item: 'Back-in-stock alert',
    phrase: 'back in stock alerts',
  },
  { slug: 'pre-order', label: 'Pre-order', item: 'Pre-order', phrase: 'pre-orders' },
  {
    slug: 'before-after',
    label: 'Before and after slider',
    item: 'Before/after image slider',
    phrase: 'a before and after slider',
  },
  { slug: 'lookbooks', label: 'Lookbooks', item: 'Lookbooks', phrase: 'lookbooks' },
  {
    slug: 'volume-pricing',
    label: 'Quantity pricing',
    item: 'Quantity pricing',
    phrase: 'quantity pricing',
  },
  { slug: 'gift-wrapping', label: 'Gift wrapping', item: 'Gift wrapping', phrase: 'gift wrapping' },
  { slug: 'age-check', label: 'Age check', item: 'Age verifier', phrase: 'an age check' },
  {
    slug: 'right-to-left',
    label: 'Right-to-left text',
    item: 'Right-to-left',
    phrase: 'right-to-left text',
  },
] as const;
export type Need = (typeof NEEDS)[number]['slug'];

export interface FinderState {
  sells?: string | undefined;
  budget?: Budget | undefined;
  needs: Need[];
  screens: Device;
}

export function readFinderState(sp: URLSearchParams, industries: readonly string[]): FinderState {
  const sells = (sp.get('sells') ?? sp.get('category') ?? '').trim().toLowerCase();
  const budget = sp.get('budget');
  const wanted = new Set((sp.get('needs') ?? '').toLowerCase().split(','));
  return {
    sells: industries.includes(sells) ? sells : undefined,
    budget: budget === 'free' || isMaxPrice(budget) ? budget : undefined,
    needs: NEEDS.filter((n) => wanted.has(n.slug)).map((n) => n.slug),
    screens: sp.get('screens') === 'mobile' ? 'mobile' : 'desktop',
  };
}

export function finderHref(
  state: FinderState,
  patch: Partial<FinderState> = {},
  hash = '',
): string {
  const s = { ...state, ...patch };
  const q: string[] = [];
  if (s.sells) q.push(`sells=${encodeURIComponent(s.sells)}`);
  if (s.budget) q.push(`budget=${s.budget}`);
  if (s.needs.length) q.push(`needs=${s.needs.join(',')}`);
  if (s.screens === 'mobile') q.push('screens=mobile');
  return `/theme-finder${q.length ? `?${q.join('&')}` : ''}${hash ? `#${hash}` : ''}`;
}

export const inBudget = (t: ThemeListItem, budget: Budget | undefined): boolean => {
  if (!budget) return true;
  return budget === 'free' ? t.price.cents === 0 : withinPrice(t.price.cents, budget);
};

export const hasNeeds = (t: ThemeListItem, needs: readonly Need[]): boolean =>
  needs.every((n) => {
    const item = NEEDS.find((x) => x.slug === n)?.item;
    return !!item && !!t.evidence?.features.includes(item);
  });
