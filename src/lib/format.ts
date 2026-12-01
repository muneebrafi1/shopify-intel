/** Display formatting. Keep all number/date/price formatting here so the site reads consistently. */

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
  const split = subtitle.match(/^(.*?)( · \d+ apps?)$/i);
  const head = (split ? split[1] : subtitle).trim();
  const tail = split ? split[2] : '';
  let name = head.replace(/\s+theme\s+theme$/i, ' theme');
  const core = name.replace(/\s+theme$/i, '').trim();
  const isHandle = /^[a-z0-9._-]+(?:\/[a-z0-9._-]+)*\/?$/i.test(core) && /[-/]/.test(core);
  if (isHandle) name = 'Custom theme';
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
  'com', 'org', 'net', 'io', 'co', 'shop', 'store', 'app', 'dev', 'edu', 'gov', 'us', 'uk',
  'au', 'ca', 'de', 'fr', 'es', 'it', 'nl', 'dk', 'se', 'no', 'fi', 'jp', 'in', 'nz', 'eu',
  'me', 'tv', 'cc', 'gg', 'to', 'fm', 'so', 'ai', 'xyz', 'ch', 'ie', 'sg', 'za', 'info', 'biz',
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

/** "auraframes.com" → "Auraframes"; "domum-design.com" → "Domum Design". */
export function brandTitleFromDomain(domain: string): string {
  const host = displayDomain(domain);
  const labels = host.split('.').filter(Boolean);
  while (labels.length > 1 && PUBLIC_LABELS.has(labels[labels.length - 1]!.toLowerCase())) {
    labels.pop();
  }
  const sld = labels[labels.length - 1] ?? host;
  const words = sld.split(/[-_]+/).filter(Boolean).map(titleCaseWord);
  return words.join(' ') || host;
}

/**
 * Visible store title: a real name when we have one, otherwise a brand-style title
 * derived from the domain. Raw domain strings ("auraframes.com") are not used as H1s.
 */
export function storeDisplayName(name: string | null | undefined, domain: string): string {
  const trimmed = (name ?? '').trim();
  if (trimmed && !isRawDomainLabel(trimmed, domain)) return trimmed;
  return brandTitleFromDomain(domain);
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
