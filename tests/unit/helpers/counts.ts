/** Seed sizes read from the data, so tests follow curation instead of hard-coding it. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '../../..');
const json = <T>(rel: string) => JSON.parse(readFileSync(join(root, rel), 'utf8')) as T;

type Detection = { domain: string; theme: string | null; apps: string[] };
const { aliases } = json<{ aliases: Record<string, string> }>('data/curation/store-aliases.json');
const picked = new Set(
  json<{ stores: { domain: string }[] }>('data/curation/stores.json').stores.map((s) => s.domain),
);
const extraFile = join(root, 'data/seed/detections-extra.json');
/** The 930-store scan plus curated stores found later by our own crawl. */
const ALL: Detection[] = [
  ...json<Detection[]>('data/seed/detections-930.json'),
  ...(existsSync(extraFile) ? json<Detection[]>('data/seed/detections-extra.json') : []),
];
/** The stores the site lists and counts: picked by hand, and not the second address of another. */
export const DETECTIONS = ALL.filter((s) => picked.has(s.domain) && !(s.domain in aliases));
export const CURATED = DETECTIONS.length;
/** In the database, never shown. */
export const HIDDEN = ALL.length - CURATED;
/** Every store counted. The same as CURATED: nothing else is listed. */
export const SCANNED = CURATED;
/** Stores where an app (detection slug) was detected. */
export const appStores = (slug: string) => DETECTIONS.filter((d) => d.apps.includes(slug)).length;
/** Stores on a theme (by detected name, case-insensitive). */
export const themeStores = (name: string) =>
  DETECTIONS.filter((d) => d.theme?.toLowerCase() === name.toLowerCase()).length;
/** Placeholder screenshots in a fresh seed: home, collection, product × desktop, mobile. */
export const PLACEHOLDER_SHOTS = CURATED * 3 * 2;
