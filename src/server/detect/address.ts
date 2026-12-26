/**
 * Turns what a visitor typed into the one host we may open, or says exactly what is wrong with it.
 *
 * The theme detector fetches hosts strangers type, so this is the gate: public https hostnames on
 * the default port, nothing else. `hostProblem` runs again on every redirect target
 * (fetch-store.ts). WHATWG URL parsing first canonicalises the odd spellings (0x7f.1, 2130706433
 * and 017700000001 all become 127.0.0.1; unicode dots and full-width letters become ASCII).
 */

export type AddressProblem =
  | 'empty'
  | 'too-long'
  | 'not-an-address'
  | 'no-ending'
  | 'scheme'
  | 'credentials'
  | 'email'
  | 'port'
  | 'ip'
  | 'private'
  | 'own-site'
  | 'shopify-site'
  | 'other-platform';

export type ParsedAddress =
  | { ok: true; host: string }
  /** `hint`: a host we could check instead (an email's domain). */
  | { ok: false; problem: AddressProblem; hint?: string };

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD = /^(?:[a-z]{2,24}|xn--[a-z0-9-]{2,59})$/;

/** Names that never belong to a public site (RFC 2606, 6761, 6762, 7686 and common LAN suffixes). */
const PRIVATE_TLDS = new Set([
  'localhost',
  'local',
  'localdomain',
  'internal',
  'intranet',
  'private',
  'corp',
  'home',
  'lan',
  'mail',
  'workgroup',
  'test',
  'example',
  'invalid',
  'onion',
  'arpa',
  'alt',
]);
/** Public names whose DNS answers with whatever (private) address is in the name. */
const REBINDING = [
  'nip.io',
  'sslip.io',
  'xip.io',
  'localtest.me',
  'lvh.me',
  'vcap.me',
  'lacolhost.com',
  'traefik.me',
];
/** Places people paste a brand's profile from. They are never a Shopify store themselves. */
const OTHER_PLATFORMS = [
  'instagram.com',
  'facebook.com',
  'tiktok.com',
  'youtube.com',
  'pinterest.com',
  'linkedin.com',
  'twitter.com',
  'x.com',
  'google.com',
  'amazon.com',
  'etsy.com',
  'ebay.com',
  'linktr.ee',
];

const under = (host: string, parent: string) => host === parent || host.endsWith(`.${parent}`);

/** Why we must not open this hostname, or null when it is a plausible public site. */
export function hostProblem(
  hostname: string,
  ownHosts: readonly string[] = [],
): AddressProblem | null {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (host.startsWith('[') || /^\d+(?:\.\d+){3}$/.test(host)) return 'ip';
  const labels = host.split('.');
  const tld = labels[labels.length - 1] ?? '';
  if (PRIVATE_TLDS.has(tld)) return 'private';
  if (labels.length < 2) return 'no-ending';
  if (host.length > 253 || !labels.every((l) => LABEL.test(l)) || !TLD.test(tld))
    return 'not-an-address';
  if (REBINDING.some((d) => under(host, d))) return 'private';
  if (ownHosts.some((d) => d !== '' && under(host, d.toLowerCase()))) return 'own-site';
  return null;
}

/** Longest input we look at: product links with tracking parameters are long, hosts are not. */
const MAX_INPUT = 2048;

export function parseStoreAddress(input: string, ownHosts: readonly string[] = []): ParsedAddress {
  // Quotes, angle brackets and the invisible characters that come along with copy and paste.
  const text = input
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .trim()
    .replace(/^[<"'“‘(]+|[>"'”’),;]+$/g, '')
    .replace(/^view-source:/i, '');
  const fail = (problem: AddressProblem, hint?: string): ParsedAddress =>
    hint ? { ok: false, problem, hint } : { ok: false, problem };
  if (!text) return fail('empty');
  if (text.length > MAX_INPUT) return fail('too-long');
  if (/[\s\u0000-\u001f\u007f]/.test(text)) return fail('not-an-address');

  let candidate = text;
  if (!/^https?:\/\//i.test(text)) {
    if (
      /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ||
      /^(?:javascript|data|mailto|file|blob|about|tel):/i.test(text)
    )
      return fail('scheme');
    candidate = `https://${text.replace(/^\/+/, '')}`;
  }
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return fail('not-an-address');
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (url.username || url.password) {
    const isEmail = !url.password && /^[^@/\s:]+@[^@/\s]+$/.test(text);
    return isEmail && !hostProblem(host, ownHosts) ? fail('email', host) : fail('credentials');
  }
  if (url.port) return fail('port');

  // admin.shopify.com/store/<handle> is what an owner has open: check that store's address.
  const admin = /^\/store\/([a-z0-9][a-z0-9-]{0,60})(?:\/|$)/i.exec(url.pathname);
  if (host === 'admin.shopify.com' && admin)
    return { ok: true, host: `${admin[1]!.toLowerCase()}.myshopify.com` };

  const problem = hostProblem(host, ownHosts);
  if (problem) return fail(problem);
  if (under(host, 'shopify.com')) return fail('shopify-site');
  if (OTHER_PLATFORMS.some((d) => under(host, d))) return fail('other-platform');
  return { ok: true, host };
}

/** `www.` never tells two stores apart; every other subdomain can. */
export const bareHost = (host: string): string =>
  host
    .toLowerCase()
    .replace(/\.+$/, '')
    .replace(/^www\./, '');

/** The host and every parent with at least two labels: shop.brand.com → shop.brand.com, brand.com. */
export function hostAndParents(host: string): string[] {
  const labels = bareHost(host).split('.');
  return labels.slice(0, -1).map((_, i) => labels.slice(i).join('.'));
}
