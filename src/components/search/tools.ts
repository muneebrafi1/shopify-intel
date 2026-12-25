/**
 * Pages worth finding from the search box, and the test for "this is a web address". Shared by
 * /search and the command palette.
 */
import type { IconName } from '~/components/ui/icons';

export interface Tool {
  href: string;
  title: string;
  about: string;
  icon: IconName;
  /** Other words people may type for it. */
  words: string;
}

export const TOOLS: readonly Tool[] = [
  {
    href: '/theme-detector',
    title: 'Check a store',
    about: 'See the theme and apps any store runs',
    icon: 'storefront',
    words: 'theme detector what theme which apps scan inspect lookup url website',
  },
  {
    href: '/theme-finder',
    title: 'Find a theme',
    about: 'Themes ranked by what stores like yours use',
    icon: 'paint-brush',
    words: 'theme finder which theme best theme choose recommend quiz free paid',
  },
  {
    href: '/compare',
    title: 'Compare',
    about: 'Two themes or two apps, side by side',
    icon: 'scales',
    words: 'versus vs difference better',
  },
  {
    href: '/alternatives',
    title: 'App alternatives',
    about: 'What else does the same job',
    icon: 'puzzle-piece',
    words: 'instead of replace similar cheaper',
  },
  {
    href: '/sections',
    title: 'Page sections',
    about: 'Heroes, buy boxes, reviews and more from real stores',
    icon: 'stack',
    words: 'section library examples inspiration design layout',
  },
  {
    href: '/guides',
    title: 'Guides',
    about: 'What our captures and scans show, with numbers',
    icon: 'article',
    words: 'learn how to statistics data blog most used',
  },
  {
    href: '/teardowns',
    title: 'Store teardowns',
    about: 'How one store is built, part by part',
    icon: 'browser',
    words: 'case study analysis example',
  },
  {
    href: '/stores',
    title: 'All stores',
    about: 'Browse by industry, theme or app',
    icon: 'storefront',
    words: 'examples inspiration industry list',
  },
  {
    href: '/saved',
    title: 'Saved',
    about: 'What you kept in this browser',
    icon: 'bookmark-simple',
    words: 'bookmarks favourites favorites my list',
  },
  {
    href: '/developers',
    title: 'API and MCP server',
    about: 'Use the data in your own tools',
    icon: 'gear',
    words: 'developer json openapi claude chatgpt',
  },
];

/** App jobs shown before anyone types, in the order shops usually need them (category slugs). */
export const JOBS: readonly string[] = [
  'reviews',
  'email-and-sms',
  'upsell-and-bundles',
  'loyalty-and-rewards',
  'subscriptions',
  'search-and-merchandising',
  'cart-and-checkout',
  'product-options-and-sizing',
  'shipping-and-returns',
  'chat-and-support',
];

/** The three things people come to do, for before anyone has typed. */
export const START = TOOLS.slice(0, 3);

const wordsOf = (v: string) =>
  v
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** Pages whose name or other words start with every word of the query. */
export function matchTools(q: string): Tool[] {
  const typed = wordsOf(q);
  if (typed.length === 0 || q.trim().length < 3) return [];
  return TOOLS.filter((t) => {
    const known = wordsOf(`${t.title} ${t.words}`);
    return typed.every((w) => known.some((k) => k.startsWith(w)));
  }).slice(0, 2);
}

/** "https://www.gymshark.com/products/x" → "gymshark.com". Null when it is not an address. */
export function asDomain(q: string): string | null {
  const m =
    /^(?:https?:\/\/)?(?:www\.)?((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24})(?:[/?#:].*)?$/i.exec(
      q.trim(),
    );
  return m ? m[1]!.toLowerCase() : null;
}

export const detectorHref = (domain: string) => `/theme-detector?url=${encodeURIComponent(domain)}`;
