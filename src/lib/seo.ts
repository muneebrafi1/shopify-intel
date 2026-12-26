/**
 * What search engines read, shared by every page: titles, descriptions, the noindex rule for
 * filtered views, lowercase addresses and schema.org data. The rules are in docs/SEO.md.
 */
import { LEGAL_ENTITY, SITE_NAME, SITE_TAGLINE } from '../config/site.ts';

/** Results cut a title at about this many characters. */
const TITLE_MAX = 65;
/** Results cut a description at about this many characters. */
const DESCRIPTION_MAX = 155;

/** Page title and brand; the brand gives way when the whole would be cut off. */
export function fullTitle(title?: string): string {
  if (!title) return `${SITE_NAME}: ${SITE_TAGLINE}`;
  const whole = `${title} | ${SITE_NAME}`;
  return whole.length > TITLE_MAX ? title : whole;
}

/** The first version that fits; list them from most to least telling. */
export const fitting = (max: number, ...versions: string[]): string =>
  versions.find((v) => v.length <= max) ?? versions[versions.length - 1] ?? '';

/** The sentences of a text that show whole; without one, as many words as fit. */
function clip(text: string): string {
  if (text.length <= DESCRIPTION_MAX) return text;
  const start = text.slice(0, DESCRIPTION_MAX);
  const end = Math.max(start.lastIndexOf('. '), start.lastIndexOf('? '));
  return end > 60 ? start.slice(0, end + 1) : `${start.slice(0, start.lastIndexOf(' '))}…`;
}
type Sentence = string | null | undefined | false;
/**
 * A first sentence, then as many of the others as still show whole in results. A list is one
 * sentence in several lengths: the first that fits is used.
 */
export const describe = (first: string, ...more: (Sentence | Sentence[])[]): string =>
  more.reduce<string>((text, option) => {
    const fits = [option].flat().find((s) => s && text.length + 1 + s.length <= DESCRIPTION_MAX);
    return fits ? `${text} ${fits}` : text;
  }, clip(first));

/** Parameters that only say where a visitor came from. */
const TRACKING =
  /^(utm_\w+|gclid|gbraid|wbraid|dclid|srsltid|fbclid|msclkid|ttclid|twclid|li_fat_id|igshid|mc_[ce]id|_gl|_ga|ref|via|source)$/i;

/**
 * Whether the address asks for a view of a page: a filter, a sort order, a device, page two.
 * Views are noindex, follow and point at the plain page (BaseLayout does both).
 */
export const isView = (url: URL): boolean =>
  [...url.searchParams.keys()].some((k) => !TRACKING.test(k));

/** Slugs and domains are lowercase: the address to redirect to, or null when it is right. */
export function lowercaseHref(url: URL): string | null {
  const path = url.pathname.toLowerCase();
  return path === url.pathname ? null : `${path}${url.search}`;
}

/**
 * An app on fewer scanned stores than this has an alternatives page that is nearly the same as
 * its neighbors' (we have little to say about the app itself), so it is noindex.
 */
export const MIN_ALTERNATIVES_STORES = 5;
/** An app category needs this many stores and apps to say something. */
export const MIN_CATEGORY_STORES = 5;
export const MIN_CATEGORY_APPS = 3;
/** Theme galleries below this repeat the theme page, which already shows those stores. */
export const MIN_GALLERY_STORES = 6;
/**
 * "Best themes for <industry>" needs this many of its stores on a theme we have a profile for;
 * below it the ranking rests on a handful of stores, so the page is noindex and says so.
 */
export const MIN_INDUSTRY_THEME_STORES = 15;
/** "Best apps for <industry>": hand-picked stores in the industry the shares are measured on. */
export const MIN_INDUSTRY_APP_STORES = 30;
/** /apps/<app>/stores: the app page already shows a few stores, as with theme galleries. */
export const MIN_APP_GALLERY_STORES = 6;
/** App categories folded into a bigger one (data/curation/apps.json, merge_categories). */
export const MOVED_APP_CATEGORIES: Readonly<Record<string, string>> = {
  'social-and-video': 'video-and-ugc',
  'gifts-other': 'upsell-and-bundles',
};

// ---- schema.org ---------------------------------------------------------------------------
export type LdNode = Record<string, unknown>;
export interface Crumb {
  label: string;
  href?: string;
}

/** The publisher, the same node everywhere, so mentions add up to one organization. */
export function organization(site: URL | string): LdNode {
  const abs = (path: string) => new URL(path, site).href;
  return {
    '@type': 'Organization',
    '@id': abs('/#organization'),
    name: SITE_NAME,
    legalName: LEGAL_ENTITY,
    url: abs('/'),
    logo: { '@type': 'ImageObject', url: abs('/icon-512.png'), width: 512, height: 512 },
  };
}

export function website(site: URL | string, description: string): LdNode {
  const abs = (path: string) => new URL(path, site).href;
  return {
    '@type': 'WebSite',
    '@id': abs('/#website'),
    name: SITE_NAME,
    url: abs('/'),
    description,
    inLanguage: 'en',
    publisher: { '@id': abs('/#organization') },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${abs('/search')}?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

/** Home, then the crumbs the page shows. The last one is the page itself. */
export function breadcrumbList(
  site: URL | string,
  crumbs: readonly Crumb[],
  pageHref: string,
): LdNode {
  const items = crumbs[0]?.href === '/' ? crumbs : [{ label: 'Home', href: '/' }, ...crumbs];
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.label,
      item: new URL(c.href ?? pageHref, site).href,
    })),
  };
}

export function itemList(
  site: URL | string,
  name: string,
  items: readonly { name: string; href: string }[],
  { total = items.length, offset = 0 }: { total?: number; offset?: number } = {},
): LdNode {
  return {
    '@type': 'ItemList',
    name,
    numberOfItems: total,
    itemListElement: items.map((x, i) => ({
      '@type': 'ListItem',
      position: offset + i + 1,
      name: x.name,
      url: new URL(x.href, site).href,
    })),
  };
}

/** One script for the page. "<" is escaped so no store or app name can close the tag. */
export const ldScript = (nodes: readonly LdNode[]): string =>
  JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': nodes.map(({ '@context': _, ...node }) => node),
  }).replaceAll('<', '\\u003c');

/** A question the page answers in plain sight (ui/Questions.astro). `a` is plain text. */
export interface Question {
  q: string;
  a: string;
  /** One link that takes the answer further. */
  href?: string;
  linkLabel?: string;
}

/** Structured data for questions that are visible on the page. Leave out when there are none. */
export const faqPage = (questions: readonly Question[]): LdNode => ({
  '@type': 'FAQPage',
  mainEntity: questions.map(({ q, a }) => ({
    '@type': 'Question',
    name: q,
    acceptedAnswer: { '@type': 'Answer', text: a },
  })),
});
