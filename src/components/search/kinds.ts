/**
 * Search result kinds: page order, labels and the index each one belongs to. Shared by /search
 * and its result rows.
 */
import type { IconName } from '~/components/ui/icons';
import type { SearchKind } from '~/server/api/v1/types';

export interface KindInfo {
  one: string;
  many: string;
  /** Tab label (short). */
  tab: string;
  href: string;
  all: string;
  icon: IconName;
}

export const KIND: Record<SearchKind, KindInfo> = {
  store: {
    one: 'Store',
    many: 'Stores',
    tab: 'Stores',
    href: '/stores',
    all: 'All stores',
    icon: 'storefront',
  },
  theme: {
    one: 'Theme',
    many: 'Themes',
    tab: 'Themes',
    href: '/themes',
    all: 'All themes',
    icon: 'paint-brush',
  },
  app: {
    one: 'App',
    many: 'Apps',
    tab: 'Apps',
    href: '/apps',
    all: 'All apps',
    icon: 'puzzle-piece',
  },
  'app-category': {
    one: 'Apps by job',
    many: 'Apps by job',
    tab: 'Jobs',
    href: '/apps/categories',
    all: 'All app jobs',
    icon: 'squares-four',
  },
  'section-type': {
    one: 'Section',
    many: 'Page sections',
    tab: 'Sections',
    href: '/sections',
    all: 'All sections',
    icon: 'stack',
  },
  vendor: {
    one: 'Theme maker',
    many: 'Theme makers',
    tab: 'Makers',
    href: '/themes',
    all: 'All themes',
    icon: 'tag-simple',
  },
  teardown: {
    one: 'Teardown',
    many: 'Store teardowns',
    tab: 'Teardowns',
    href: '/teardowns',
    all: 'All teardowns',
    icon: 'article',
  },
};

/** Page and tab order: products first, then stores and the rest. */
export const ORDER: SearchKind[] = [
  'theme',
  'app',
  'store',
  'section-type',
  'app-category',
  'vendor',
  'teardown',
];

/** Kinds with an exact title match lead; everything else follows ORDER. */
export function leadKinds<T extends { kind: SearchKind; items: { title: string }[] }>(
  q: string,
  groups: T[],
): T[] {
  const needle = q.trim().toLowerCase();
  const exact = new Set(
    needle
      ? groups
          .filter((g) => g.items.some((i) => i.title.toLowerCase() === needle))
          .map((g) => g.kind)
      : [],
  );
  const rank = (k: SearchKind) => {
    const i = ORDER.indexOf(k);
    return (exact.has(k) ? 0 : 10) + (i === -1 ? 50 : i);
  };
  return [...groups].sort((a, b) => rank(a.kind) - rank(b.kind));
}

export const isKind = (value: string | null): value is SearchKind =>
  !!value && (ORDER as string[]).includes(value);
