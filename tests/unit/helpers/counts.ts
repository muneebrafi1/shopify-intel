/** Seed sizes read from the data, so tests follow curation instead of hard-coding it. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '../../..');
const json = <T>(rel: string) => JSON.parse(readFileSync(join(root, rel), 'utf8')) as T;

type Detection = { domain: string; theme: string | null; apps: string[] };
const { aliases } = json<{ aliases: Record<string, string> }>('data/curation/store-aliases.json');
export const QUALITY = json<{
  hidden: Record<string, string>;
  captures: Record<string, string>;
  best: string[];
}>('data/curation/quality.json');
/** Every store picked by hand, shown or not. */
export const PICKED = new Set([
  ...json<{ domain: string }[]>('data/seed/stores.json').map((s) => s.domain),
  ...json<{ stores: { domain: string }[] }>('data/curation/stores.json').stores.map(
    (s) => s.domain,
  ),
]);
const extraFile = join(root, 'data/seed/detections-extra.json');
/** The 930-store scan plus curated stores found later by our own crawl. */
const ALL: Detection[] = [
  ...json<Detection[]>('data/seed/detections-930.json'),
  ...(existsSync(extraFile) ? json<Detection[]>('data/seed/detections-extra.json') : []),
];
const scanned = new Set(ALL.map((s) => s.domain));
/** Picked, and not the second address of a store we also scanned. */
const canonical = (domain: string) => PICKED.has(domain) && !scanned.has(aliases[domain] ?? '');
export const isListed = (domain: string) => canonical(domain) && !(domain in QUALITY.hidden);
/** The stores the site lists and counts: picked by hand, not a second address, not taken down. */
export const DETECTIONS = ALL.filter((s) => isListed(s.domain));
/** The finest stores, in the order they lead every list. */
export const BEST = QUALITY.best.filter(isListed);
export const CURATED = DETECTIONS.length;
/** In the database, never shown: scanned but not picked, second addresses and stores taken down. */
export const HIDDEN = ALL.length - CURATED;
/** Every store counted. The same as CURATED: nothing else is listed. */
export const SCANNED = CURATED;
/** Stores where an app (detection slug) was detected. */
export const appStores = (slug: string) => DETECTIONS.filter((d) => d.apps.includes(slug)).length;
/** Stores on a theme (by detected name, case-insensitive). */
export const themeStores = (name: string) =>
  DETECTIONS.filter((d) => d.theme?.toLowerCase() === name.toLowerCase()).length;
/** Placeholder screenshots the site shows: home, collection, product × desktop, mobile. */
export const PLACEHOLDER_SHOTS = CURATED * 3 * 2;
/** Stores the seed plans pages for: a store taken down keeps its plan, so it can come back. */
export const PLANNED = ALL.filter((s) => canonical(s.domain)).length;
/** The theme catalogue (data/seed/themes.json). */
export const THEMES =
  json<{ slug: string; price: string | null; vendor: string | null }[]>('data/seed/themes.json');
