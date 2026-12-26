/**
 * Search result kinds: labels, icons and the index each one belongs to. Shared by /search and its
 * result rows. The order of the groups is the API's: what answers the query best comes first.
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
  industry: {
    one: 'Industry',
    many: 'Industries',
    tab: 'Industries',
    href: '/stores/category',
    all: 'All industries',
    icon: 'storefront',
  },
  comparison: {
    one: 'Comparison',
    many: 'Side by side',
    tab: 'Compare',
    href: '/compare',
    all: 'All comparisons',
    icon: 'scales',
  },
  guide: {
    one: 'Guide',
    many: 'Guides',
    tab: 'Guides',
    href: '/guides',
    all: 'All guides',
    icon: 'article',
  },
};

export const isKind = (value: string | null): value is SearchKind =>
  !!value && Object.hasOwn(KIND, value);
