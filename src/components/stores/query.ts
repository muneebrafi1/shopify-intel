/**
 * URL state for /stores. Filters are query params (shareable, crawlable, work without JS).
 *
 * Scope (owner decision, 17 Nov 2026): the page shows the curated stores by default, with or
 * without filters. `scope=all` includes every detected store.
 *
 * View rules:
 *  - curated: `grid` (default) shows captures as cards; `view=index` shows the same stores as a
 *    table.
 *  - all: always the table. Most detected stores have no capture, so a card grid would be a
 *    wall of empty wells; `view` is ignored.
 */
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
export type StoreScope = 'curated' | 'all';

export interface StoreQuery {
  filters: Partial<Record<FilterKey, string>>;
  /** Domain or name search (prefix match in the API). */
  q: string | null;
  scope: StoreScope;
  sort: StoreSort;
  /** The view as requested in the URL (null = the scope's default). */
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

export const defaultView = (scope: StoreScope): StoreView => (scope === 'all' ? 'index' : 'grid');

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
  const scope: StoreScope = sp.get('scope') === 'all' ? 'all' : 'curated';
  const sortParam = sp.get('sort');
  const sort = (STORE_SORTS.find((s) => s.value === sortParam)?.value ?? DEFAULT_SORT) as StoreSort;
  const v = sp.get('view');
  const viewParam: StoreView | null = v === 'grid' || v === 'index' ? v : null;
  const view: StoreView = scope === 'all' ? 'index' : (viewParam ?? defaultView(scope));
  const cursor = clean(sp.get('cursor'), 400) ?? null;
  const pRaw = Number.parseInt(sp.get('p') ?? '1', 10);
  const p = cursor && Number.isFinite(pRaw) && pRaw > 1 ? Math.min(pRaw, 10_000) : 1;
  return { filters, q, scope, sort, viewParam, view, cursor, p };
}

/** Build a /stores URL. Defaults (curated scope, our order, the scope's view) are omitted. */
export function storesHref(
  filters: StoreQuery['filters'],
  opts: {
    q?: string | null;
    scope?: StoreScope;
    sort?: StoreSort;
    view?: StoreView | null;
    cursor?: string | null;
    p?: number;
  } = {},
): string {
  const sp = new URLSearchParams();
  const scope = opts.scope ?? 'curated';
  if (opts.q) sp.set('q', opts.q);
  if (scope === 'all') sp.set('scope', 'all');
  for (const key of FILTER_KEYS) {
    const value = filters[key];
    if (value) sp.set(key, value);
  }
  if (opts.sort && opts.sort !== DEFAULT_SORT) sp.set('sort', opts.sort);
  if (scope === 'curated' && opts.view && opts.view !== defaultView(scope)) {
    sp.set('view', opts.view);
  }
  if (opts.cursor) {
    sp.set('cursor', opts.cursor);
    if (opts.p && opts.p > 1) sp.set('p', String(opts.p));
  }
  const qs = sp.toString();
  return qs ? `/stores?${qs}` : '/stores';
}

/** API input for the current filters and search (without scope/limit/cursor). */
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
const letters = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
export function themeKind(store: {
  domain: string;
  display_name: string;
  theme: Parameters<typeof themeName>[0];
}): ThemeKind {
  if (store.theme.theme) return 'known';
  const name = themeName(store.theme);
  if (name === 'Theme not detected') return 'none';
  if (name === 'Custom theme') return 'custom';
  const own = [store.display_name, store.domain.split('.')[0]!].map(letters);
  return own.some((n) => n.length >= 4 && letters(name).includes(n)) ? 'custom' : 'named';
}

/** The theme for a swing tag from the theme info alone: null when we could not tell. */
export const themeTag = (t: Parameters<typeof themeName>[0]): string | null => {
  const name = themeName(t);
  return name === 'Theme not detected' ? null : name;
};

/** The same for a whole store, which also spots a theme named after the store itself. */
export const storeThemeTag = (store: Parameters<typeof themeKind>[0]): string | null => {
  const kind = themeKind(store);
  return kind === 'none' ? null : kind === 'custom' ? 'Custom theme' : themeName(store.theme);
};
