/**
 * The home page's hand-made picks and the exact API inputs they lead to. The page and
 * scripts/ops/rebuild-page-cache.ts both read them here, so the precomputed payloads always match
 * what the page asks for.
 */
import picks from '../../../data/curation/home-picks.json' with { type: 'json' };
import type { Device } from '../../lib/taxonomy.ts';

export interface GalleryPick {
  domain: string;
  device: Device;
}
export interface SectionPick {
  type: string;
  /** None: the crop that leads the type's own page. */
  store?: string;
  device?: Device;
}

export const WINDOW = picks.window as { domain: string; tags: 'low' | 'high' }[];
/** The store whose home page is read section by section. */
export const INSPECT = picks.inspect;
export const KNOWN = picks.known;
export const GALLERY = picks.gallery as GalleryPick[];
export const SECTIONS = picks.sections as SectionPick[];
export const TEARDOWN = picks.teardown;
export const COMPARE = picks.compare;
export const HOME_GUIDES = picks.guides;

/** The industry shown before the visitor picks one: a clear pattern in a common business. */
export const FIRST_INDUSTRY = 'beauty';

export const storesInput = {
  domains: [...new Set([...[...WINDOW, ...GALLERY].map((s) => s.domain), INSPECT])],
  limit: 60,
  facets: false,
};

/** The best-looking stores of one industry, for the row of captures under its numbers. */
export const industryStoresInput = (category: string) => ({
  category,
  sort: 'best' as const,
  limit: 8,
  facets: false,
});

/** The crops that need a lookup of their own: the inspected page already comes with its sections. */
export const SECTION_LOOKUPS = SECTIONS.filter(
  (s): s is Required<SectionPick> => !!s.store && s.store !== INSPECT,
);

export const sectionInput = (s: Required<SectionPick>) => ({
  type: s.type,
  store: s.store,
  device: s.device,
  limit: 1,
  facets: false,
});

/** The picked pairs that have a compare page, in the picked order. */
export const pickPairs = <T extends { slug: string }>(items: readonly T[]): T[] =>
  COMPARE.flatMap((slug) => items.find((c) => c.slug === slug) ?? []);

/** App slugs of the pairs; theme pairs read their facts from getInsights instead. */
export const compareAppsInput = (
  pairs: readonly { kind: string; a: { slug: string }; b: { slug: string } }[],
) => ({
  slugs: [...new Set(pairs.filter((p) => p.kind === 'app').flatMap((p) => [p.a.slug, p.b.slug]))],
  limit: 40,
  facets: false,
});
