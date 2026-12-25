/**
 * Hidden alias domains 301 to the canonical store kept in the catalogue.
 */
import aliasesFile from '../../data/curation/store-aliases.json';

const aliases = (aliasesFile as { aliases: Record<string, string> }).aliases;

export function normalizeStoreDomain(domain: string): string {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\.+$/, '');
}

/** Canonical domain if `domain` is a hidden alias; otherwise null. */
export function canonicalStoreDomain(domain: string): string | null {
  const key = normalizeStoreDomain(domain);
  const dest = aliases[key];
  return dest && dest !== key ? dest : null;
}
