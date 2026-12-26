/** Display formatting. Keep all number/date/price formatting here so the site reads consistently. */

import storeNames from '../../data/curation/store-names.json' with { type: 'json' };

const LOCALE = 'en-US';

/** 50275 → "50,275"; 1234567 → "1.2M" when compact. */
export function formatCount(n: number, opts: { compact?: boolean } = {}): string {
  if (opts.compact && Math.abs(n) >= 10_000) {
    return new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumFractionDigits: 1 }).format(
      n,
    );
  }
  return n.toLocaleString(LOCALE);
}

/** 41.18 → "41.2%" (input is already a percentage). Small shares keep one decimal. */
export function formatPercent(pct: number, digits = 1): string {
  return `${pct.toFixed(pct >= 10 ? Math.min(digits, 1) : digits)}%`;
}

/** "2026-11-17" or ISO → "17 Nov 2026". Dates are shown in UTC so they match the data. */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d =
    typeof value === 'string'
      ? new Date(value.length === 10 ? `${value}T00:00:00Z` : value)
      : value;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

/** Price in cents → "$400", "$9.99", "Free". */
export function formatPrice(
  cents: number | null | undefined,
  opts: { currency?: string; free?: string } = {},
): string {
  if (cents === null || cents === undefined) return '—';
  if (cents === 0) return opts.free ?? 'Free';
  const value = cents / 100;
  return new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency: opts.currency ?? 'USD',
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/** pluralize(1, 'store') → "1 store"; pluralize(3, 'store') → "3 stores". */
export function pluralize(n: number, singular: string, plural = `${singular}s`): string {
  return `${formatCount(n)} ${n === 1 ? singular : plural}`;
}

/** Strip protocol and trailing slash for display: "https://www.youngla.com/" → "youngla.com". */
export function displayDomain(urlOrDomain: string): string {
  return urlOrDomain
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/$/, '');
}

/** Clean a store search subtitle: no "theme theme", and kebab theme handles become "Custom theme". */
export function tidyStoreSubtitle(subtitle: string | null | undefined): string | null {
  if (!subtitle) return subtitle ?? null;
  // Older search indexes joined the two facts with a middle dot.
  const split = subtitle.match(/^(.*?)(?: ·|,) (\d+ apps?)$/i);
  const head = (split?.[1] ?? subtitle).trim();
  const tail = split ? `, ${split[2]}` : '';
  let name = head.replace(/\s+theme\s+theme$/i, ' theme');
  const core = name.replace(/\s+theme$/i, '').trim();
  if (isInternalThemeName(core)) name = 'Custom theme';
  return name + tail;
}

/** Names from our StorePeek signatures when the App Store listing is gone or mis-titled. */
const APP_DISPLAY_NAMES: Record<string, string> = {
  app25967: 'Searchspring',
  'bundler-bundles': 'Bundler',
  'sc-easy-redirects': 'Easy Redirects',
  sendlane: 'Sendlane',
  'whatsapp-chat-for-support': 'Pushdaddy WhatsApp',
};

/** Dead App Store listings come back as "Oh no! That page doesn't exist." — show a real name. */
export function tidyAppName(name: string | null | undefined, slug: string): string {
  if (APP_DISPLAY_NAMES[slug]) return APP_DISPLAY_NAMES[slug];
  const raw = (name ?? '').trim();
  if (raw && !/^oh no!/i.test(raw)) return raw;
  const digits = /^app(\d+)$/i.exec(slug);
  if (digits) return `App ${digits[1]}`;
  return slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Host labels that are public suffixes, dropped when deriving a brand title. */
const PUBLIC_LABELS = new Set([
  'com',
  'org',
  'net',
  'io',
  'co',
  'shop',
  'store',
  'app',
  'dev',
  'edu',
  'gov',
  'us',
  'uk',
  'au',
  'ca',
  'de',
  'fr',
  'es',
  'it',
  'nl',
  'dk',
  'se',
  'no',
  'fi',
  'jp',
  'in',
  'nz',
  'eu',
  'me',
  'tv',
  'cc',
  'gg',
  'to',
  'fm',
  'so',
  'ai',
  'xyz',
  'ch',
  'ie',
  'sg',
  'za',
  'info',
  'biz',
]);

function isRawDomainLabel(name: string, domain: string): boolean {
  const host = displayDomain(domain).toLowerCase();
  const lower = name.toLowerCase();
  if (lower !== host && lower !== domain.toLowerCase() && lower !== `www.${host}`) return false;
  // Stylized brands that include the TLD ("Nuts.com", "RAGS.com") keep their name.
  if (name !== name.toLowerCase() && /[A-Z]/.test(name) && name.includes('.')) return false;
  return true;
}

function titleCaseWord(word: string): string {
  if (word.length <= 3 && word === word.toUpperCase()) return word;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/** Short connectors allowed only between longer words. */
const SHORT_WORDS = new Set(['and', 'the', 'for', 'with', 'in', 'of', 'by']);

/**
 * Dictionary used to split concatenated domain labels ("magicspoon" → "Magic Spoon").
 * Length-4+ English words plus a few brand-common stems; unknown labels stay one word.
 */
const COMPOUND_WORDS = new Set([
  ...SHORT_WORDS,
  'active',
  'agent',
  'all',
  'aura',
  'bar',
  'bare',
  'base',
  'beam',
  'beauty',
  'bell',
  'blue',
  'bone',
  'bones',
  'book',
  'books',
  'bottle',
  'box',
  'bright',
  'brook',
  'camp',
  'candle',
  'care',
  'car',
  'cars',
  'city',
  'clean',
  'cloth',
  'club',
  'coffee',
  'common',
  'cook',
  'cookware',
  'cozy',
  'craft',
  'cream',
  'dark',
  'design',
  'door',
  'drink',
  'drinks',
  'dry',
  'east',
  'element',
  'elements',
  'estate',
  'farm',
  'field',
  'fire',
  'folk',
  'food',
  'form',
  'frame',
  'frames',
  'free',
  'fresh',
  'friend',
  'friends',
  'full',
  'garden',
  'gate',
  'gold',
  'good',
  'goods',
  'green',
  'grove',
  'hair',
  'hand',
  'happy',
  'hard',
  'head',
  'heart',
  'hello',
  'high',
  'hill',
  'home',
  'honey',
  'house',
  'howdy',
  'iron',
  'island',
  'kind',
  'king',
  'kitchen',
  'lab',
  'labs',
  'land',
  'leaf',
  'life',
  'light',
  'line',
  'linen',
  'little',
  'live',
  'long',
  'love',
  'made',
  'magazine',
  'magic',
  'mark',
  'market',
  'matcha',
  'mellow',
  'mill',
  'mineral',
  'minerals',
  'momentous',
  'moon',
  'nest',
  'new',
  'night',
  'north',
  'ocean',
  'official',
  'open',
  'other',
  'others',
  'outdoor',
  'outdoors',
  'over',
  'paper',
  'park',
  'period',
  'petite',
  'plant',
  'play',
  'plus',
  'point',
  'port',
  'press',
  'pride',
  'prime',
  'protein',
  'proteins',
  'pure',
  'rain',
  'rare',
  'real',
  'rich',
  'ridge',
  'rise',
  'river',
  'road',
  'room',
  'rose',
  'sacred',
  'salt',
  'sand',
  'sea',
  'seed',
  'self',
  'shop',
  'side',
  'skin',
  'sky',
  'snow',
  'soft',
  'south',
  'space',
  'spoon',
  'star',
  'state',
  'steel',
  'stone',
  'store',
  'story',
  'studio',
  'supply',
  'tea',
  'textile',
  'theory',
  'time',
  'tree',
  'true',
  'twine',
  'valley',
  'view',
  'vital',
  'voice',
  'voices',
  'ware',
  'water',
  'wear',
  'well',
  'west',
  'white',
  'wide',
  'wild',
  'wind',
  'wine',
  'wood',
  'work',
  'works',
  'world',
  'yard',
]);

/** Split "magicspoon" into ["magic", "spoon"] when every part is in the dictionary. */
export function splitCompoundLabel(label: string): string[] {
  const s = label.toLowerCase();
  if (s.length < 8) return [s];
  const memo = new Map<number, string[] | null>();
  const walk = (i: number): string[] | null => {
    if (i === s.length) return [];
    const hit = memo.get(i);
    if (hit !== undefined) return hit;
    let best: string[] | null = null;
    for (let j = i + 1; j <= s.length; j++) {
      const part = s.slice(i, j);
      const ok = COMPOUND_WORDS.has(part) && (part.length >= 4 || SHORT_WORDS.has(part));
      if (!ok) continue;
      const rest = walk(j);
      if (!rest) continue;
      const next = [part, ...rest];
      if (
        !best ||
        next.length < best.length ||
        (next.length === best.length && part.length > best[0]!.length)
      ) {
        best = next;
      }
    }
    memo.set(i, best);
    return best;
  };
  const parts = walk(0);
  if (!parts || parts.length < 2) return [s];
  const long = parts.filter((p) => p.length >= 4).length;
  if (long === 0) return [s];
  return parts;
}

/** "magicspoon.com" → "Magic Spoon"; "domum-design.com" → "Domum Design". */
export function brandTitleFromDomain(domain: string): string {
  const host = displayDomain(domain);
  const labels = host.split('.').filter(Boolean);
  while (labels.length > 1 && PUBLIC_LABELS.has(labels[labels.length - 1]!.toLowerCase())) {
    labels.pop();
  }
  const sld = labels[labels.length - 1] ?? host;
  const chunks = sld.split(/[-_]+/).filter(Boolean);
  const words = chunks.flatMap((chunk) => splitCompoundLabel(chunk)).map(titleCaseWord);
  return words.join(' ') || host;
}

/** "toys-and-hobbies" or "Toys & hobbies" → "Toys & hobbies". */
const CATEGORY_NAMES: Record<string, string> = {
  apparel: 'Apparel',
  'home-and-garden': 'Home & garden',
  'food-and-drink': 'Food & drink',
  beauty: 'Beauty',
  jewelry: 'Jewelry',
  'bags-and-accessories': 'Bags & accessories',
  'health-and-wellness': 'Health & wellness',
  footwear: 'Footwear',
  'sports-and-outdoors': 'Sports & outdoors',
  'kids-and-baby': 'Kids & baby',
  'toys-and-hobbies': 'Toys & hobbies',
  pets: 'Pets',
  activewear: 'Activewear',
  electronics: 'Electronics',
};

export function categoryDisplayName(slugOrName: string | null | undefined): string | null {
  if (!slugOrName) return null;
  const raw = slugOrName.trim();
  if (!raw) return null;
  const mapped = CATEGORY_NAMES[raw.toLowerCase()];
  if (mapped) return mapped;
  if (!raw.includes('-') && /[A-Z&]/.test(raw)) return raw;
  return raw
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => (w === 'and' ? '&' : titleCaseWord(w)))
    .join(' ')
    .replace('& ', '& ');
}

/**
 * Visible store title: a real name when we have one, otherwise a brand-style title
 * derived from the domain. Raw domain strings ("auraframes.com") are not used as H1s.
 */
/** What page titles add to a brand: "Antler® Luggage Official Store" → "Antler Luggage". */
const NAME_NOISE =
  /\s+(?:official|online)(?:\s+(?:online|web))?(?:\s*(?:store|shop|site|webshop|website))?$/i;

export function storeDisplayName(name: string | null | undefined, domain: string): string {
  const known = (storeNames.names as Record<string, string>)[domain.toLowerCase()];
  if (known) return known;
  const trimmed = (name ?? '')
    .replace(/[®™©]/g, '')
    .replace(/\s+\|.*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(NAME_NOISE, '');
  if (trimmed && !isRawDomainLabel(trimmed, domain)) return trimmed;
  return brandTitleFromDomain(domain);
}

/**
 * Merchant deploy labels that should not appear as a theme name: git refs
 * (`release/1.45.1`, `repo/main`), working titles (`[Production] BFCM 11/26`),
 * and version-led strings (`1.8.4 - UK Specific`). Official theme names win
 * separately in displayThemeName.
 */
const INTERNAL_THEME_NAME =
  /^\[|\b(production|staging|uat|bfcm|black friday|cyber|post[- ]sale|copy of|backup|refs\/|branch|github|live|form submit|untitled|draft|deploy)\b|\d{1,2}[/-]\d{1,2}\b|^main\b|\/main$/i;
const THEME_PATH_HANDLE = /^[a-z0-9._-]+(?:\/[a-z0-9._-]+){1,}\/?$/i;
const THEME_REF_PREFIX = /^(release|hotfix|feature|bugfix|develop|refs)[\/:]/i;
const THEME_VERSION_LED = /^v?\d+\.\d+(?:\.\d+)*(?:\s|$| - )/i;
// Merchant titles like "cultiver-usa/2026-Master - Living" or "thread/main | BOGO".
const THEME_INTERNAL_PATH =
  /\/(?:main|master|develop|release|hotfix|deploy)(?:[\/\s\-|]|$)|\/\d{4}[-]?master\b/i;
// Pipe-separated working titles ("GIFT GUIDE + MINI | NZ-Deploy-Nov-18") are never a theme product.
const THEME_PIPE = /\|/;

export function isInternalThemeName(raw: string | null | undefined): boolean {
  const name = raw?.trim() ?? '';
  if (!name) return true;
  if (INTERNAL_THEME_NAME.test(name)) return true;
  if (THEME_PATH_HANDLE.test(name)) return true;
  if (THEME_REF_PREFIX.test(name)) return true;
  if (THEME_VERSION_LED.test(name)) return true;
  if (THEME_INTERNAL_PATH.test(name)) return true;
  if (THEME_PIPE.test(name)) return true;
  return false;
}

/** Visible theme label: official name, else a real theme name, else "Custom theme". */
export function displayThemeName(opts: {
  officialName?: string | null;
  rawName?: string | null;
  label?: string | null;
  isCustom?: boolean;
}): string {
  const official = opts.officialName?.trim();
  if (official) return official;
  if (opts.isCustom) return 'Custom theme';
  for (const value of [opts.rawName, opts.label]) {
    const raw = value?.trim();
    if (!raw) continue;
    if (raw === 'Custom theme' || raw === 'Theme not detected') return raw;
    if (isInternalThemeName(raw)) return 'Custom theme';
    return raw;
  }
  return 'Custom theme';
}

/** Retitle store refs on a cached payload so list/detail HTML picks up brand titles. */
export function applyStoreDisplayNames<T>(payload: T): T {
  const seen = new Set<object>();
  const walk = (value: unknown): void => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    const rec = value as Record<string, unknown>;
    if (typeof rec.domain === 'string' && typeof rec.display_name === 'string') {
      const name = typeof rec.name === 'string' ? rec.name : rec.display_name;
      rec.display_name = storeDisplayName(name, rec.domain);
    }
    for (const item of Object.values(rec)) walk(item);
  };
  walk(payload);
  return payload;
}
