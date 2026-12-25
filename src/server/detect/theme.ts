/**
 * From what a page prints about its theme to a name a visitor recognises.
 *
 * Order of trust: the Theme Store number (it cannot be mistyped), then the theme's own name
 * (`schema_name`, kept when a merchant renames their copy). Working titles such as
 * "[Production] BFCM" are never shown; the same rule as the rest of the site (lib/format.ts).
 */
import { isInternalThemeName } from '../../lib/format.ts';
import type { PrintedTheme } from './read-page.ts';

export interface KnownTheme {
  slug: string;
  name: string;
  theme_store_id: number | null;
}

export interface ThemeReading {
  /**
   * catalogue: a theme we have a page for. named: a real theme name we have no page for.
   * own: named after the store itself, so built for it. custom: no usable name.
   */
  kind: 'catalogue' | 'named' | 'own' | 'custom';
  slug: string | null;
  /** Null for `own` and `custom`. */
  name: string | null;
  version: string | null;
  theme_store_id: number | null;
  /** What named it. */
  basis: 'store-number' | 'theme-name' | null;
  /** The merchant gave their copy another label. */
  renamed: boolean;
}

const key = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]/g, '');

/** A theme name fit to print: short, made of words, not a web address or a phone number. */
function printable(name: string | null): string | null {
  const s = name?.replace(/\s+/g, ' ').trim() ?? '';
  if (!s || s.length > 40 || isInternalThemeName(s)) return null;
  if (!/^[\p{L}\p{N}][\p{L}\p{N} &'’.+()-]*$/u.test(s)) return null;
  if (/\d{6,}|\b(?:www|https?)\b|\.[a-z]{2,}\b/i.test(s)) return null;
  return s;
}

const VERSION = /^v?\d{1,4}(?:\.\d{1,4}){0,3}$/i;
export const cleanVersion = (v: string | null): string | null =>
  v && VERSION.test(v.trim()) ? v.trim().replace(/^v/i, '') : null;

/** True when a theme carries the store's own name: "Allbirds 2.0" on allbirds.com. */
export function isNamedAfterStore(themeName: string, domain: string, storeName?: string | null) {
  const theme = key(themeName)
    .replace(/\d+$/, '')
    .replace(/theme$/, '');
  const own = [domain.replace(/^www\./, '').split('.')[0] ?? '', storeName ?? '']
    .map(key)
    .filter((k) => k.length >= 3);
  return (
    theme.length >= 3 && own.some((k) => theme === k || (k.length >= 5 && theme.startsWith(k)))
  );
}

export function describeTheme(
  printed: PrintedTheme,
  ctx: { domain: string; known: readonly KnownTheme[]; official?: string | null },
): ThemeReading {
  const id = printed.theme_store_id;
  const schema = printable(printed.schema_name);
  const version = cleanVersion(printed.schema_version);
  const byId = id === null ? undefined : ctx.known.find((t) => t.theme_store_id === id);
  const official = id === null ? null : (ctx.official ?? null);
  const base = official ?? schema;
  const match = byId ?? (base ? ctx.known.find((t) => key(t.name) === key(base)) : undefined);
  const name = match?.name ?? base;
  const label = printed.name ? key(printed.name) : '';
  const shared = {
    version,
    theme_store_id: id,
    renamed: !!name && label !== '' && !label.startsWith(key(name)),
  };
  const basis = byId || official ? 'store-number' : name ? 'theme-name' : null;
  if (match) return { kind: 'catalogue', slug: match.slug, name: match.name, basis, ...shared };
  if (name && id === null && isNamedAfterStore(name, ctx.domain))
    return { kind: 'own', slug: null, name: null, basis: null, ...shared, renamed: false };
  if (name) return { kind: 'named', slug: null, name, basis, ...shared };
  return { kind: 'custom', slug: null, name: null, basis: null, ...shared, renamed: false };
}
