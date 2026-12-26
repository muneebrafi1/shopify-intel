/**
 * Shared logic for the sections library pages (/sections and /sections/<type>): reading filter
 * params from the URL, building links that keep the other params, turning the API's facets into
 * the browse bar and the device switch, and resolving the search box to a filter.
 * Filters are URL state, so everything here produces plain hrefs that work without JavaScript.
 */
import type { FilterGroup } from '~/components/ui/BrowseBar.astro';
import type { SegmentedItem } from '~/components/ui/Segmented.astro';
import {
  DEVICES,
  PAGE_TYPES,
  SECTION_TYPES,
  FEATURED_SECTION_TYPE_ORDER,
  pageTypeName,
  type Device,
  type PageType,
  type SectionType,
} from '~/lib/taxonomy';
import { api } from '~/server/api';
import type { Facet, ListSectionsOutput, SectionCard, ThemeRef } from '~/server/api/v1/types';

export const PAGE_SIZE = 24;

export interface LibraryFilters {
  /** Slug of the industry the store is in. */
  industry?: string | undefined;
  page?: PageType | undefined;
  device?: Device | undefined;
  theme?: string | undefined;
  app?: string | undefined;
  /** Store domain (set from the search box; the API's `store` filter). */
  store?: string | undefined;
  /** 'store' = the API's ingest order (a store's pages section by section). Default: mixed. */
  sort?: 'store' | undefined;
}

const PAGE_SLUGS = PAGE_TYPES.map((p) => p.slug) as readonly string[];
const DEVICE_SLUGS = DEVICES.map((d) => d.slug) as readonly string[];
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,80}$/;
const DOMAIN_RE = /^[a-z0-9][a-z0-9.-]{1,251}[a-z0-9]$/;

export const isSectionType = (slug: string | undefined): slug is SectionType =>
  !!slug && SECTION_TYPES.some((t) => t.slug === slug);

/** Reads the filter params. Unknown page types/devices and malformed slugs are ignored. */
export function readFilters(url: URL): LibraryFilters {
  const q = url.searchParams;
  const pick = (key: string) => q.get(key)?.trim().toLowerCase() || undefined;
  const page = pick('page');
  const device = pick('device');
  const theme = pick('theme');
  const app = pick('app');
  const store = pick('store');
  const industry = pick('industry');
  return {
    industry: industry && SLUG_RE.test(industry) ? industry : undefined,
    page: page && PAGE_SLUGS.includes(page) ? (page as PageType) : undefined,
    device: device && DEVICE_SLUGS.includes(device) ? (device as Device) : undefined,
    theme: theme && SLUG_RE.test(theme) ? theme : undefined,
    app: app && SLUG_RE.test(app) ? app : undefined,
    store: store && DOMAIN_RE.test(store) ? store : undefined,
    sort: q.get('sort') === 'store' ? 'store' : undefined,
  };
}

/** Filters that narrow the results (sort doesn't). */
export const activeFilterCount = (f: LibraryFilters) =>
  [f.industry, f.page, f.device, f.theme, f.app, f.store].filter(Boolean).length;

/** `?industry=…&page=…` in a stable order (or '' when nothing is set). */
export function filterQuery(f: LibraryFilters, extra: Record<string, string | undefined> = {}) {
  const q = new URLSearchParams();
  if (f.industry) q.set('industry', f.industry);
  if (f.page) q.set('page', f.page);
  if (f.device) q.set('device', f.device);
  if (f.theme) q.set('theme', f.theme);
  if (f.app) q.set('app', f.app);
  if (f.store) q.set('store', f.store);
  if (f.sort) q.set('sort', f.sort);
  for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** Library URL for a type (or all types) with the given filters (and sort). */
export const libraryHref = (type: SectionType | null, f: LibraryFilters = {}) =>
  `${type ? `/sections/${type}` : '/sections'}${filterQuery(f)}`;

/** The API's sort for the library's `sort` param. */
export const apiSort = (f: LibraryFilters) => (f.sort === 'store' ? 'id' : 'mixed');

// ---------------------------------------------------------------------------------------------
// Browse bar
// ---------------------------------------------------------------------------------------------
/** "be-yours" → "Be Yours", for a theme or app that is not among the counted ones. */
const asName = (slug: string) =>
  slug.replace(/(^|-)([a-z0-9])/g, (_, dash, c) => (dash ? ' ' : '') + c.toUpperCase());
/** Keep a selected value visible even when it has no results under the other filters. */
const withSelected = (list: Facet[], value: string | undefined, label?: string): Facet[] =>
  value && !list.some((x) => x.value === value)
    ? [{ value, label: label ?? asName(value), count: 0 }, ...list]
    : list;

/**
 * Browse-bar groups: industry, page, theme, app, the section types (shown as the pill row) and the
 * store when one was picked through search. Device has its own switch (deviceItems). A menu
 * with one choice that changes nothing is left out.
 */
export function buildFilterGroups(
  facets: ListSectionsOutput['facets'],
  type: SectionType | null,
  f: LibraryFilters,
): FilterGroup[] {
  const here = (next: LibraryFilters) => libraryHref(type, next);
  const typeTotal = facets.types.reduce((sum, t) => sum + t.count, 0);
  const pageFacets = [...facets.page_types].sort(
    (a, b) => PAGE_SLUGS.indexOf(a.value) - PAGE_SLUGS.indexOf(b.value),
  );

  const industries = facets.categories ?? [];
  const groups: FilterGroup[] = [
    {
      key: 'industry',
      label: 'Industry',
      options: [
        {
          label: 'All industries',
          href: here({ ...f, industry: undefined }),
          selected: !f.industry,
        },
        ...withSelected(industries, f.industry).map((i) => ({
          label: i.label,
          href: here({ ...f, industry: i.value }),
          selected: i.value === f.industry,
          count: i.count,
        })),
      ],
    },
    {
      key: 'page',
      label: 'Page',
      options: [
        { label: 'All pages', href: here({ ...f, page: undefined }), selected: !f.page },
        ...withSelected(pageFacets, f.page, f.page && pageTypeName(f.page)).map((p) => ({
          label: pageTypeName(p.value),
          href: here({ ...f, page: p.value as PageType }),
          selected: p.value === f.page,
          count: p.count,
        })),
      ],
    },
    {
      key: 'theme',
      label: 'Theme',
      options: [
        { label: 'All themes', href: here({ ...f, theme: undefined }), selected: !f.theme },
        ...withSelected(facets.themes, f.theme).map((t) => ({
          label: t.label,
          href: here({ ...f, theme: t.value }),
          selected: t.value === f.theme,
          count: t.count,
        })),
      ],
    },
    {
      key: 'app',
      label: 'App',
      options: [
        { label: 'All apps', href: here({ ...f, app: undefined }), selected: !f.app },
        ...withSelected(facets.apps, f.app).map((a) => ({
          label: a.label,
          href: here({ ...f, app: a.value }),
          selected: a.value === f.app,
          count: a.count,
        })),
      ],
    },
    {
      key: 'type',
      label: 'Type',
      options: [
        { label: 'All types', href: libraryHref(null, f), selected: !type, count: typeTotal },
        ...SECTION_TYPES.filter(
          (t) => t.slug === type || facets.types.some((x) => x.value === t.slug),
        )
          .slice()
          .sort((a, b) => {
            const order = FEATURED_SECTION_TYPE_ORDER as readonly string[];
            const ia = order.indexOf(a.slug);
            const ib = order.indexOf(b.slug);
            const ra = ia === -1 ? order.length : ia;
            const rb = ib === -1 ? order.length : ib;
            return ra - rb || a.name.localeCompare(b.name);
          })
          .map((t) => ({
            label: t.name,
            href: libraryHref(t.slug, f),
            selected: t.slug === type,
            count: facets.types.find((x) => x.value === t.slug)?.count ?? 0,
          })),
      ],
    },
  ];
  if (f.store) {
    groups.push({
      key: 'store',
      label: 'Store',
      options: [
        { label: 'All stores', href: here({ ...f, store: undefined }), selected: false },
        { label: f.store, href: here(f), selected: true },
      ],
    });
  }
  return groups.filter((g) => g.options.length > 2 || g.options.some((o, i) => i && o.selected));
}

/** What a visitor calls the device: "phone" and "desktop". */
export const deviceWord = (device: Device) => (device === 'mobile' ? 'phone' : 'desktop');
export const otherDevice = (device: Device): Device => (device === 'mobile' ? 'desktop' : 'mobile');

/**
 * The device switch (links, URL state). A device without a single picture under the other filters
 * cannot be chosen, and says so.
 */
export function deviceItems(
  type: SectionType | null,
  f: LibraryFilters,
  facets: ListSectionsOutput['facets'],
): SegmentedItem[] {
  const none = (device: Device) =>
    device !== f.device && !facets.devices.some((d) => d.value === device && d.count > 0)
      ? `no ${deviceWord(device)} pictures ${type ? 'of this part ' : ''}yet`
      : undefined;
  return [
    {
      label: 'All',
      value: 'all',
      href: libraryHref(type, { ...f, device: undefined }),
      selected: !f.device,
    },
    {
      label: 'Desktop',
      value: 'desktop',
      icon: 'desktop',
      href: libraryHref(type, { ...f, device: 'desktop' }),
      selected: f.device === 'desktop',
      unavailable: none('desktop'),
    },
    {
      label: 'Phone',
      value: 'mobile',
      icon: 'device-mobile',
      href: libraryHref(type, { ...f, device: 'mobile' }),
      selected: f.device === 'mobile',
      unavailable: none('mobile'),
    },
  ];
}

/** Ways out of a combination without results: each one drops a filter and has examples. */
export function waysOut(
  type: SectionType | null,
  f: LibraryFilters,
  facets: ListSectionsOutput['facets'],
): { label: string; href: string }[] {
  const without = (patch: Partial<LibraryFilters>) => libraryHref(type, { ...f, ...patch });
  return [
    ...(f.device && facets.devices.length > 0
      ? [
          {
            label: `Show ${deviceWord(otherDevice(f.device))} pictures`,
            href: without({ device: otherDevice(f.device) }),
          },
        ]
      : []),
    ...(f.industry && (facets.categories ?? []).length > 0
      ? [{ label: 'From every industry', href: without({ industry: undefined }) }]
      : []),
    ...(f.page && facets.page_types.length > 0
      ? [{ label: 'Look on all pages', href: without({ page: undefined }) }]
      : []),
    ...(f.app && facets.apps.length > 0
      ? [{ label: 'From any app', href: without({ app: undefined }) }]
      : []),
    ...(f.theme && facets.themes.length > 0
      ? [{ label: 'On any theme', href: without({ theme: undefined }) }]
      : []),
    ...(type && facets.types.length > 0
      ? [{ label: 'Every kind of section', href: libraryHref(null, f) }]
      : []),
  ].slice(0, 3);
}

// ---------------------------------------------------------------------------------------------
// Search box
// ---------------------------------------------------------------------------------------------
/**
 * The library has no free-text index, so the search box resolves a query to the closest filter:
 * a section type first, then a theme, an app, a store (site search does the fuzzy matching).
 * Returns the URL to redirect to, or null when nothing matches.
 */
export async function resolveSearch(
  q: string,
  type: SectionType | null,
  f: LibraryFilters,
): Promise<string | null> {
  const query = q.trim().slice(0, 100);
  if (!query) return null;
  let groups;
  try {
    ({
      data: { groups },
    } = await api.search({
      q: query,
      kinds: ['section-type', 'industry', 'theme', 'app', 'store'],
      limit: 1,
    }));
  } catch {
    return null;
  }
  const first = (kind: string) => groups.find((g) => g.kind === kind)?.items[0];
  const next = { ...f };
  const typeHit = first('section-type');
  if (typeHit && isSectionType(typeHit.ref)) return libraryHref(typeHit.ref, next);
  // "jewelry": the whole industry, before one store with the word in its name.
  if (groups[0]?.kind === 'industry')
    return libraryHref(type, { ...next, industry: groups[0].items[0]!.ref });
  const theme = first('theme');
  if (theme) return libraryHref(type, { ...next, theme: theme.ref });
  const app = first('app');
  if (app) return libraryHref(type, { ...next, app: app.ref });
  const store = first('store');
  // One store: the other filters would only hide what it has.
  if (store && DOMAIN_RE.test(store.ref))
    return libraryHref(type, { device: next.device, store: store.ref });
  return null;
}

// ---------------------------------------------------------------------------------------------
// Where sections sit on a store
// ---------------------------------------------------------------------------------------------
/** The library's four shelves, each in the order a shopper meets the sections. */
export const PLACES: ReadonlyArray<{
  slug: string;
  title: string;
  description: string;
  types: readonly SectionType[];
}> = [
  {
    slug: 'home',
    title: 'On the home page',
    description: 'Everything stores put between the header and the footer.',
    types: [
      'hero',
      'slideshow',
      'featured-collection',
      'collection-list',
      'image-with-text',
      'video',
      'rich-text',
      'testimonials',
      'ugc-gallery',
      'logo-list',
      'blog-posts',
      'loyalty',
    ],
  },
  {
    slug: 'product',
    title: 'On the product page',
    description: 'What persuades someone to press add to cart, and what reassures them after.',
    types: [
      'buy-box',
      'product-gallery',
      'product-details',
      'reviews',
      'upsell',
      'faq',
      'trust-badges',
      'recently-viewed',
    ],
  },
  {
    slug: 'collection',
    title: 'On the collection page',
    description: 'How shoppers narrow a long list to the one they want.',
    types: ['product-grid', 'collection-header', 'filters'],
  },
  {
    slug: 'everywhere',
    title: 'On every page',
    description: 'The frame around the store. Small, and seen more than anything else.',
    types: ['header', 'announcement-bar', 'footer', 'newsletter', 'breadcrumbs', 'shipping-bar'],
  },
];

// ---------------------------------------------------------------------------------------------
// Captions
// ---------------------------------------------------------------------------------------------
/** "Hero, Taylor Stitch": how a section is named in saved lists and shares. */
export const sectionName = (s: SectionCard) => `${s.type.name}, ${s.store.display_name}`;

/** "Prestige theme", or null when the theme is not one we have on record. */
export const themeName = (theme: Pick<ThemeRef, 'name'> | null) =>
  theme ? (/theme$/i.test(theme.name) ? theme.name : `${theme.name} theme`) : null;

/** "Product page", "Content page", "404 page". */
export function pageLabel(page: string) {
  const name = pageTypeName(page);
  return /page$/i.test(name) ? name : `${name} page`;
}

export const fmt = (n: number) => n.toLocaleString('en-US');

/** "a", "a and b", "a, b and c". */
export const listWords = (words: readonly string[]) =>
  words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
/** 1 → "first", 11 → "11th". */
export const ordinal = (n: number) => ORDINALS[n - 1] ?? `${n}th`;
