/**
 * URL state for /stores. Filters are query params (shareable, crawlable, work without JS).
 *
 * `view`: `grid` (default) shows the stores' pages as cards; `view=index` shows the same stores as
 * a table. The site lists one set of stores, the ones we picked; the page sends old `?scope=`
 * links to the same address without it (see currentHref).
 */
import { OTHER_THEMES } from '~/components/industry/trades';
import { displayThemeName } from '~/lib/format';

export const STORE_SORTS = [
  { value: 'best', label: 'Our order' },
  { value: 'rank', label: 'Most popular sites' },
  { value: 'apps', label: 'Most apps' },
  { value: 'recent', label: 'Last checked' },
  { value: 'domain', label: 'A to Z' },
] as const;
export type StoreSort = (typeof STORE_SORTS)[number]['value'];
export const DEFAULT_SORT: StoreSort = 'best';

export const FILTER_KEYS = ['theme', 'app', 'category', 'currency', 'country', 'capture'] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];
export type CaptureFilter = 'planned' | 'captured';
export type StoreView = 'grid' | 'index';

export interface StoreQuery {
  filters: Partial<Record<FilterKey, string>>;
  /** Domain or name search (prefix match in the API). */
  q: string | null;
  sort: StoreSort;
  /** The view as requested in the URL (null = the default). */
  viewParam: StoreView | null;
  view: StoreView;
  cursor: string | null;
  /** 1-based page number that travels with the cursor (row numbers continue across pages). */
  p: number;
}

const clean = (v: string | null, max = 80) => {
  const s = v?.trim();
  return s && s.length <= max ? s : undefined;
};

const DEFAULT_VIEW: StoreView = 'grid';

/**
 * Where an old link leads now, or null when the address is current. `scope` chose between two
 * lists that have become one; a cursor made for the other list goes with it.
 */
export function currentHref(url: URL): string | null {
  if (!url.searchParams.has('scope')) return null;
  const sp = new URLSearchParams(url.searchParams);
  for (const key of ['scope', 'cursor', 'p']) sp.delete(key);
  const qs = sp.toString();
  return qs ? `${url.pathname}?${qs}` : url.pathname;
}

export function parseStoreQuery(url: URL): StoreQuery {
  const sp = url.searchParams;
  const filters: StoreQuery['filters'] = {};
  const theme = clean(sp.get('theme'))?.toLowerCase();
  const app = clean(sp.get('app'))?.toLowerCase();
  const category = clean(sp.get('category'))?.toLowerCase();
  const currency = clean(sp.get('currency'), 3)?.toUpperCase();
  const country = clean(sp.get('country'), 2)?.toUpperCase();
  const capture = sp.get('capture');
  if (theme) filters.theme = theme;
  if (app) filters.app = app;
  if (category) filters.category = category;
  if (currency && /^[A-Z]{3}$/.test(currency)) filters.currency = currency;
  if (country && /^[A-Z]{2}$/.test(country)) filters.country = country;
  if (capture === 'planned' || capture === 'captured') filters.capture = capture;

  const q = clean(sp.get('q'), 100) ?? null;
  const sortParam = sp.get('sort');
  const sort = (STORE_SORTS.find((s) => s.value === sortParam)?.value ?? DEFAULT_SORT) as StoreSort;
  const v = sp.get('view');
  const viewParam: StoreView | null = v === 'grid' || v === 'index' ? v : null;
  const view: StoreView = viewParam ?? DEFAULT_VIEW;
  const cursor = clean(sp.get('cursor'), 400) ?? null;
  const pRaw = Number.parseInt(sp.get('p') ?? '1', 10);
  const p = cursor && Number.isFinite(pRaw) && pRaw > 1 ? Math.min(pRaw, 10_000) : 1;
  return { filters, q, sort, viewParam, view, cursor, p };
}

/** Build a /stores URL. Defaults (our order, the grid) are omitted. */
export function storesHref(
  filters: StoreQuery['filters'],
  opts: {
    q?: string | null;
    sort?: StoreSort;
    view?: StoreView | null;
    cursor?: string | null;
    p?: number;
  } = {},
): string {
  const sp = new URLSearchParams();
  if (opts.q) sp.set('q', opts.q);
  for (const key of FILTER_KEYS) {
    const value = filters[key];
    if (value) sp.set(key, value);
  }
  if (opts.sort && opts.sort !== DEFAULT_SORT) sp.set('sort', opts.sort);
  if (opts.view && opts.view !== DEFAULT_VIEW) sp.set('view', opts.view);
  if (opts.cursor) {
    sp.set('cursor', opts.cursor);
    if (opts.p && opts.p > 1) sp.set('p', String(opts.p));
  }
  const qs = sp.toString();
  return qs ? `/stores?${qs}` : '/stores';
}

/** API input for the current filters and search (without limit/cursor). */
export function apiFilters(filters: StoreQuery['filters'], q?: string | null) {
  return {
    ...(q ? { q } : {}),
    ...(filters.theme ? { theme: filters.theme } : {}),
    ...(filters.app ? { app: filters.app } : {}),
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.currency ? { currency: filters.currency } : {}),
    ...(filters.country ? { country: filters.country } : {}),
    ...(filters.capture === 'planned' ? { curated: true } : {}),
    ...(filters.capture === 'captured' ? { captured: true } : {}),
  };
}

/** "Prestige" from a store's theme info (the version lives in its own column). */
export const themeName = (t: {
  name: string | null;
  label: string;
  theme?: { name: string } | null;
  is_custom?: boolean;
}) =>
  displayThemeName({
    officialName: t.theme?.name,
    rawName: t.name,
    label: t.label,
    isCustom: t.is_custom,
  });

/**
 * What we can say about a store's theme. known: we have a page and a price for it. named: only its
 * name. custom: its own, either marked so by the scan or named after the store ("Graza" on Graza).
 * none: we could not read it.
 */
export type ThemeKind = 'known' | 'named' | 'custom' | 'none';
/**
 * The name of a starting point or of somebody's own build, not of a theme one can buy: "Themekit
 * template theme", "Shopify Starter Theme", "BAO Boilerplate", "Hyperice Theme". No theme we know
 * on the Theme Store has one of these words in its name.
 */
const BUILD_NAME =
  /\b(starter|skeleton|boilerplate|template|custom(ized)?|agency|shopify|redesign|rebuild|development|vite)\b|\S \b(theme|base|foundation|framework)\b|_theme|\b20[12]\d\b|\bwww\.|\.com?\b|\brefs\/| - SA$|^o\/S |^(base|vanilla|creative|next|x|theme name|coming soon|by association only)$/i;
export const isBuildName = (name: string): boolean => BUILD_NAME.test(name);
const letters = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/);
export function themeKind(store: {
  domain: string;
  display_name: string;
  theme: Parameters<typeof themeName>[0];
}): ThemeKind {
  if (store.theme.theme) return 'known';
  const name = themeName(store.theme);
  if (name === 'Theme not detected') return 'none';
  if (name === 'Custom theme' || isBuildName(name)) return 'custom';
  const own = [store.display_name, store.domain.split('.')[0]!].map(letters);
  if (own.some((n) => n.length >= 4 && letters(name).includes(n))) return 'custom';
  // "Partake (dev)" on Partake Foods. A theme one can get keeps its name: "Local" on Local Eclectic.
  const [first = ''] = words(store.display_name);
  const named = first.length >= 5 && words(name).includes(first);
  return named && !OTHER_THEMES.has(name.toLowerCase()) ? 'custom' : 'named';
}

/** The theme for a swing tag from the theme info alone: null when we could not tell. */
export const themeTag = (t: Parameters<typeof themeName>[0]): string | null => {
  const name = themeName(t);
  return name === 'Theme not detected' ? null : isBuildName(name) ? 'Custom theme' : name;
};

/** The same for a whole store, which also spots a theme named after the store itself. */
export const storeThemeTag = (store: Parameters<typeof themeKind>[0]): string | null => {
  const kind = themeKind(store);
  return kind === 'none' ? null : kind === 'custom' ? 'Custom theme' : themeName(store.theme);
};
