/**
 * What one home page says about the shop behind it: is it Shopify, which theme does it print,
 * which apps does it load. App names come from the crawler's own rules (html-detect.ts); this
 * file only prepares the page for them and reads the theme more forgivingly than the crawler
 * needs to, because a visitor wants an answer for custom and headless stores too.
 */
import { detectFromHtml, type CompiledRules } from '../crawl/html-detect.ts';

/** `Shopify.theme` as the page prints it. */
export interface PrintedTheme {
  /** The merchant's own label for their copy. */
  name: string | null;
  schema_name: string | null;
  schema_version: string | null;
  theme_store_id: number | null;
}

export type PageReading =
  | {
      kind: 'storefront';
      theme: PrintedTheme | null;
      /** The Theme Store's name for the printed number, when the rules know it. */
      official: string | null;
      /** App slugs from the rules; null when there were no rules to check against. */
      apps: string[] | null;
      password: boolean;
    }
  /** Shopify without a Liquid theme: Hydrogen, or files from Shopify on a custom-built page. */
  | { kind: 'headless'; hydrogen: boolean; apps: string[] | null }
  | { kind: 'other'; platform: string | null }
  | { kind: 'bot-check' };

const text = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

/** The JSON object that starts at `from` (a `{`), or null. Gives up after 2,000 characters. */
function jsonObjectAt(html: string, from: number): Record<string, unknown> | null {
  let depth = 0;
  let quoted = false;
  const end = Math.min(html.length, from + 2_000);
  for (let i = from; i < end; i++) {
    const c = html[i];
    if (quoted) {
      if (c === '\\') i += 1;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === '{') depth += 1;
    else if (c === '}' && --depth === 0) {
      try {
        const value: unknown = JSON.parse(html.slice(from, i + 1));
        return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Reads `Shopify.theme = {"name":…,"schema_name":…,"schema_version":…,"theme_store_id":…}`. */
export function readPrintedTheme(html: string): PrintedTheme | null {
  let at = html.indexOf('Shopify.theme');
  for (let tries = 0; at >= 0 && tries < 50; tries++) {
    const m = /^Shopify\.theme\s{0,10}=\s{0,10}(?=\{)/.exec(html.slice(at, at + 40));
    const t = m ? jsonObjectAt(html, at + m[0].length) : null;
    if (t && ('schema_name' in t || 'theme_store_id' in t || 'name' in t)) {
      const id = t.theme_store_id;
      return {
        name: text(t.name, 200),
        schema_name: text(t.schema_name, 120),
        schema_version: text(t.schema_version, 40),
        theme_store_id: typeof id === 'number' && Number.isInteger(id) && id > 0 ? id : null,
      };
    }
    at = html.indexOf('Shopify.theme', at + 13);
  }
  return null;
}

const MAX_TAGS = 4_000;

/**
 * Only the parts of the page the app rules look at: script and link tags, app-block comments, and
 * the script addresses Shopify queues for apps (`var urls = [...]` in its loader). Cuts are made
 * with indexOf, so a page built to be slow to match cannot be.
 */
export function appEvidence(html: string): string {
  const out: string[] = [];
  const collect = (open: string, close: string, max: number) => {
    let at = html.indexOf(open);
    for (let n = 0; at >= 0 && n < MAX_TAGS; n++) {
      const tag = html.slice(at, at + max);
      const end = tag.indexOf(close);
      if (end > 0) out.push(tag.slice(0, end + close.length));
      at = html.indexOf(open, at + open.length);
    }
  };
  collect('<script', '>', 1_200);
  collect('<link', '>', 1_200);
  collect('<!-- BEGIN app ', '-->', 300);
  let at = html.indexOf('var urls = [');
  for (let n = 0; at >= 0 && n < 5; n++) {
    const from = at + 'var urls = '.length;
    const end = html.indexOf(']', from);
    if (end > 0 && end - from < 60_000) {
      try {
        const urls: unknown = JSON.parse(html.slice(from, end + 1));
        if (Array.isArray(urls))
          for (const u of urls.slice(0, 200))
            if (typeof u === 'string' && u.length <= 500 && !/["'<>\s]/.test(u))
              out.push(`<script src="${u}">`);
      } catch {
        // Not the loader's list.
      }
    }
    at = html.indexOf('var urls = [', at + 12);
  }
  return out.join('\n');
}

/** Moves the evidence past detectFromHtml's bot-check test, which reads the first 4,000 characters. */
const PAST_CHALLENGE_TEST = `${' '.repeat(4_000)}Shopify.shop = "";\n`;

function appsOn(html: string, rules: CompiledRules | null): string[] | null {
  if (!rules) return null;
  return detectFromHtml(PAST_CHALLENGE_TEST + appEvidence(html), rules).apps.map((a) => a.slug);
}

/** Shop software we can name from its own files. The page never supplies the name itself. */
const PLATFORMS: Array<[name: string, sign: RegExp]> = [
  ['WooCommerce', /\/plugins\/woocommerce\//],
  ['Adobe Commerce (Magento)', /\/static\/version\d+\/frontend\/|text\/x-magento-init/],
  ['BigCommerce', /cdn\d+\.bigcommerce\.com/],
  ['Salesforce Commerce Cloud', /\/on\/demandware\.(?:static|store)\//],
  ['PrestaShop', /content=["']PrestaShop["']/i],
  ['Shopware', /\/bundles\/storefront\/|\/theme\/[0-9a-f]{32}\/js\/storefront\//],
  ['Squarespace', /static1?\.squarespace\.com|assets\.squarespace\.com/],
  ['Wix', /static\.parastorage\.com|static\.wixstatic\.com/],
  ['Webflow', /cdn\.prod\.website-files\.com|assets\.website-files\.com/],
  ['WordPress', /\/wp-content\/(?:themes|plugins)\//],
];

const CHALLENGE_TITLE =
  /<title>\s*(?:Verifying your connection|Just a moment|Access denied|Attention Required|Are you a robot|Please verify)/i;

export function readPage(
  page: { html: string; headers: Headers; url: string },
  rules: CompiledRules | null,
): PageReading {
  const { html, headers } = page;
  const powered = headers.get('powered-by') ?? '';
  const theme = readPrintedTheme(html);
  if (theme || /Shopify\.shop\s{0,10}=/.test(html) || headers.has('x-shopid')) {
    const path = new URL(page.url).pathname.replace(/\/$/, '');
    return {
      kind: 'storefront',
      theme,
      official: rules?.themes[String(theme?.theme_store_id)] ?? null,
      apps: appsOn(html, rules),
      password: path.endsWith('/password'),
    };
  }
  if (CHALLENGE_TITLE.test(html.slice(0, 4_000))) return { kind: 'bot-check' };
  const hydrogen = /hydrogen|oxygen/i.test(powered) || html.includes('cdn.shopify.com/oxygen-v2/');
  if (hydrogen || /shopify/i.test(powered) || /cdn\.shopify\.com|\/cdn\/shop\//.test(html))
    return { kind: 'headless', hydrogen, apps: appsOn(html, rules) };
  return { kind: 'other', platform: PLATFORMS.find(([, sign]) => sign.test(html))?.[0] ?? null };
}
