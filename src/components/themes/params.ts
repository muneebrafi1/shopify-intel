/**
 * URL state for the themes pages. Filters are query params (shareable, crawlable, no JS):
 *   /themes?q=<text>&price=free|paid|350|400|450&vendor=<slug>&sort=usage|name|price&view=index&p=2
 *   /themes/<slug>?page=home|collection|product|cart&device=desktop|mobile&cursor=…&p=2#stores
 * One `price` param covers the API's `price` (free/paid) and `max_price`. The bands of earlier
 * links (under-300, 300-399, 400-plus) still work; the page no longer offers them.
 */
import { CORE_PAGE_TYPES, type Device, type PageType } from '~/lib/taxonomy';
import type { ThemeListItem } from '~/server/api/v1/types';
import { MAX_PRICES, isMaxPrice, upToLabel, withinPrice } from './budget';

const OLD_BANDS = {
  'under-300': 'Under $300',
  '300-399': 'From $300 to $399',
  '400-plus': 'From $400',
} as const;
const PRICES = ['free', 'paid', ...MAX_PRICES] as const;
export type PriceFilter = (typeof PRICES)[number] | keyof typeof OLD_BANDS;
const isOldBand = (v: string): v is keyof typeof OLD_BANDS => Object.hasOwn(OLD_BANDS, v);
const isPrice = (v: string): v is PriceFilter =>
  (PRICES as readonly string[]).includes(v) || isOldBand(v);

export const priceLabel = (price: PriceFilter): string =>
  price === 'free'
    ? 'Free'
    : price === 'paid'
      ? 'Paid'
      : isMaxPrice(price)
        ? upToLabel(price)
        : OLD_BANDS[price];

/** The prices worth offering for these themes: every one leads to at least one of them. */
export function priceChoices(
  themes: ReadonlyArray<Pick<ThemeListItem, 'price'>>,
  current: PriceFilter | undefined,
): PriceFilter[] {
  const fits = (price: PriceFilter) => {
    if (price === current) return true;
    return themes.some(({ price: { cents } }) =>
      price === 'free'
        ? cents === 0
        : price === 'paid'
          ? !!cents
          : isMaxPrice(price) && withinPrice(cents, price),
    );
  };
  const known: PriceFilter[] = PRICES.filter(fits);
  return current && !known.includes(current) ? [...known, current] : known;
}

export const SORTS = [
  { value: 'usage', label: 'Most used' },
  { value: 'name', label: 'Name' },
  { value: 'price', label: 'Price' },
] as const;
export type ThemeSort = (typeof SORTS)[number]['value'];

export interface IndexState {
  /** Search text (theme name or vendor, prefix match). */
  q?: string;
  price?: PriceFilter;
  vendor?: string;
  sort: ThemeSort;
  view: 'grid' | 'index';
  p: number;
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

export function readIndexState(sp: URLSearchParams): IndexState {
  const price = sp.get('price');
  const vendor = sp.get('vendor')?.trim().toLowerCase();
  const sort = sp.get('sort');
  const p = Number.parseInt(sp.get('p') ?? '1', 10);
  const q = sp.get('q')?.trim().slice(0, 100);
  return {
    q: q || undefined,
    price: price && isPrice(price) ? price : undefined,
    vendor: vendor && SLUG.test(vendor) ? vendor : undefined,
    sort: SORTS.some((s) => s.value === sort) ? (sort as ThemeSort) : 'usage',
    view: sp.get('view') === 'index' ? 'index' : 'grid',
    p: Number.isFinite(p) && p > 1 ? Math.min(p, 999) : 1,
  };
}

/** Builds a /themes URL from a state, dropping defaults so URLs stay short and canonical. */
export function indexHref(state: IndexState, patch: Partial<IndexState> = {}): string {
  const s = { ...state, p: 1, ...patch };
  const q = new URLSearchParams();
  if (s.q) q.set('q', s.q);
  if (s.price) q.set('price', s.price);
  if (s.vendor) q.set('vendor', s.vendor);
  if (s.sort !== 'usage') q.set('sort', s.sort);
  if (s.view === 'index') q.set('view', 'index');
  if (s.p > 1) q.set('p', String(s.p));
  const qs = q.toString();
  return qs ? `/themes?${qs}` : '/themes';
}

/** The API input for a price filter. */
export function apiPriceInput(price: PriceFilter | undefined) {
  if (!price) return {};
  if (price === 'free' || price === 'paid') return { price };
  return isMaxPrice(price) ? { max_price: Number(price) } : { price_band: price };
}

// ---------------------------------------------------------------------------------------------
// Detail page
// ---------------------------------------------------------------------------------------------
export interface PlateState {
  page: PageType;
  device: Device;
}

export function readPlateState(sp: URLSearchParams, pages: readonly PageType[]): PlateState {
  const page = sp.get('page') as PageType | null;
  const device = sp.get('device');
  const available = pages.length ? pages : CORE_PAGE_TYPES;
  return {
    page: page && available.includes(page) ? page : (available[0] ?? 'home'),
    device: device === 'mobile' ? 'mobile' : 'desktop',
  };
}

/** Detail URL with plate state (defaults dropped) and an optional stores-list page. */
export function detailHref(
  slug: string,
  plate: PlateState,
  extra: { cursor?: string | null; p?: number; hash?: string } = {},
): string {
  const q = new URLSearchParams();
  if (plate.page !== 'home') q.set('page', plate.page);
  if (plate.device !== 'desktop') q.set('device', plate.device);
  if (extra.cursor) q.set('cursor', extra.cursor);
  if (extra.p && extra.p > 1) q.set('p', String(extra.p));
  const qs = q.toString();
  return `/themes/${slug}${qs ? `?${qs}` : ''}${extra.hash ? `#${extra.hash}` : ''}`;
}

/** Usage rank as shown everywhere on the themes pages: "#3". Ties share a rank (API `usage.rank`). */
export const rankLabel = (rank: number | null | undefined) => (rank ? `#${rank}` : '—');

export { latestVersion } from '~/lib/version';
