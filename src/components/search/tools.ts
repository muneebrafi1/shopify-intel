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
    title: 'Theme detector',
    about: 'Check any store: its theme and its apps',
    icon: 'storefront',
    words: 'check store what theme which app apps scan inspect lookup find out url website using',
  },
  {
    href: '/theme-finder',
    title: 'Theme finder',
    about: 'Themes ranked by what stores like yours use',
    icon: 'paint-brush',
    words: 'themes find which best top good right choose pick recommend quiz free paid cheap new',
  },
  {
    href: '/stack-planner',
    title: 'Stack planner',
    about: 'Pick your apps and see the monthly bill',
    icon: 'calculator',
    words: 'apps cost costs price budget plan calculator monthly bill need which install first',
  },
  {
    href: '/compare',
    title: 'Compare',
    about: 'Two themes or two apps, side by side',
    icon: 'scales',
    words: 'comparison comparisons versus vs difference better',
  },
  {
    href: '/alternatives',
    title: 'App alternatives',
    about: 'What else does the same job',
    icon: 'puzzle-piece',
    words: 'alternative instead of replace similar cheaper',
  },
  {
    href: '/themes/for',
    title: 'Themes by industry',
    about: 'The themes stores like yours run',
    icon: 'paint-brush',
    words: 'industry industries niche sell trade',
  },
  {
    href: '/apps/for',
    title: 'Apps by industry',
    about: 'The apps stores like yours run',
    icon: 'puzzle-piece',
    words: 'industry industries niche sell trade',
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
    words: 'bookmarks favorites favourites my list',
  },
  {
    href: '/data',
    title: 'Download the data',
    about: 'Our counts as CSV and JSON files',
    icon: 'download-simple',
    words: 'csv json statistics numbers dataset export report cite',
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

/** The things people come to do, for before anyone has typed. */
export const START = TOOLS.slice(0, 4);

const wordsOf = (v: string) =>
  v
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** Words that say nothing about which page is meant: "what theme is this store using". */
const SMALL = new Set(
  `a an are do does for how i in is it my of on or shopify store stores that the their this to use
   uses with you your`.split(/\s+/),
);

/** Pages whose name or other words start with every word of the query. */
export function matchTools(q: string): Tool[] {
  const every = wordsOf(q);
  const typed = every.length > 1 ? every.filter((w) => !SMALL.has(w)) : every;
  if (typed.length === 0 || q.trim().length < 3) return [];
  // "klaviyo alternatives": the app is found by name, this page has the rest.
  if (typed.length > 1 && typed.some((w) => /^alternatives?$/.test(w)))
    return TOOLS.filter((t) => t.href === '/alternatives');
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

/** "gymshark" → "gymshark.com": a name we do not know, as the address it most likely has. */
export function guessDomain(q: string): string | null {
  const said = q
    .trim()
    .replace(/\s+(online|official|shopify|store|shop|website|theme|apps?)\b/gi, '');
  const name = said.toLowerCase().replace(/['’&.\s]+/g, '');
  const words = said.split(/\s+/).length;
  return words <= 3 && /^[a-z0-9][a-z0-9-]{2,30}$/.test(name) ? `${name}.com` : null;
}

export const detectorHref = (domain: string) => `/theme-detector?url=${encodeURIComponent(domain)}`;
