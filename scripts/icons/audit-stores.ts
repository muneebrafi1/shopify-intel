#!/usr/bin/env node
/// <reference types="node" />
/**
 * Decides which mirrored store logos are safe to show. fetch.ts takes the best-looking "logo" it
 * finds on a store's page, which is sometimes a press mention, a payment badge or a product photo
 * ("People_Magazine_logo.svg"). A wrong logo is worse than none, so a store only keeps its logo
 * when the file it came from says it is the store's own: a favicon or app icon, a file named after
 * the brand, or a plain "logo" file with nothing else in its name. The rest are listed under
 * `unverified` in data/curation/icons.json and shown as an initial (src/lib/icons.ts).
 *
 *   node scripts/icons/audit-stores.ts          # rewrite the list
 *   node scripts/icons/audit-stores.ts --print  # only show it
 *
 * To force a logo on after checking it by eye, add the domain to VERIFIED below.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../..', import.meta.url).pathname;
const MANIFEST = join(ROOT, 'data/curation/icons.json');
/** Checked by hand (see docs/HANDOFF.md). */
const VERIFIED = new Set([
  'kinto-usa.com',
  'goodhoodstore.com',
  'percivalclo.com',
  'cultiver.com',
  'margarethowell.co.uk',
]);

const FAVICON =
  /fav|apple-touch|android-chrome|site.?icon|touch.?icon|web-app-manifest|flavicon|(^|[_-])ico(n|\b)/i;
/** Words that say what a logo file looks like, not whose it is. */
const GENERIC =
  /logo(type|tipo|mark|text)?|wordmark|horizontal|vertical|primary|secondary|main|header|footer|nav|menu|bar|top|site|web|store|shop|brand|full|color|colour|black|white|blk|wht|dark|light|navy|brown|green|blue|red|gold|grey|gray|transparent|no|background|bg|rgb|cmyk|retina|small|medium|large|big|new|final|copy|square|circle|round|icon|mark|svg|png|jpe?g|webp|gif|asset|artboard|untitled|design|seo|organization|holiday|christmas|checkout|email|social|image|img|en|us|uk|usa|ltd|inc|x|px|v|crop|center|scaled|clean|current|stroke|outline|smaller|2x|3x/gi;

export function isOwnLogo(domain: string, name: string | null, from: string): boolean {
  if (VERIFIED.has(domain)) return true;
  let url: URL;
  try {
    url = new URL(from);
  } catch {
    return false;
  }
  const file = decodeURIComponent(url.pathname.split('/').pop() ?? '') + url.hash.replace('#', '-');
  if (/closeup|banner|magazine|partner/i.test(file)) return false;
  if (FAVICON.test(file)) return true;
  const flat = file.toLowerCase().replace(/[^a-z0-9]/g, '');
  const host = domain
    .split('.')[0]!
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const words = `${name ?? ''} ${domain.split('.')[0]}`
    .normalize('NFD')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (
    [host, ...words.filter((w) => w.length >= 4)].some(
      (t) => t.length >= 3 && flat.includes(t.slice(0, 8)),
    )
  ) {
    return true;
  }
  if (!/logo|wordmark/i.test(file)) return false;
  // What is left once uuids, sizes and descriptive words are gone: nothing, or the initials.
  const rest = file
    .replace(/[0-9a-f]{8}-[0-9a-f-]{20,}|[0-9a-f]{16,}/gi, '')
    .replace(GENERIC, '')
    .replace(/[^a-z]/gi, '')
    .toLowerCase();
  const initials = words.map((w) => w[0]).join('');
  return (
    rest === '' || (rest.length <= 4 && (initials.startsWith(rest) || rest.startsWith(initials)))
  );
}

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as {
  stores: Record<string, { from: string }>;
  unverified?: string[];
};
const raw = JSON.parse(readFileSync(join(ROOT, 'data/curation/stores.json'), 'utf8')) as
  { domain: string; name?: string }[] | { stores: { domain: string; name?: string }[] };
const names = new Map(
  (Array.isArray(raw) ? raw : raw.stores).map((s) => [s.domain, s.name ?? null]),
);

const unverified = Object.entries(manifest.stores)
  .filter(([domain, v]) => !isOwnLogo(domain, names.get(domain) ?? null, v.from))
  .map(([domain]) => domain)
  .sort();
console.log(`${unverified.length} of ${Object.keys(manifest.stores).length} store logos hidden`);
if (process.argv.includes('--print')) {
  for (const d of unverified) console.log(` ${d}  ${manifest.stores[d]!.from}`);
} else {
  manifest.unverified = unverified;
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
}
