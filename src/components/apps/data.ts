/**
 * Data loaders shared by the apps pages. They only compose the in-process API client (no SQL),
 * and keep the number of queries per request small (D1 allows 50 per request on the free plan;
 * `npm run budget:queries` checks the pages).
 */
import { api } from '~/server/api';
import type { AppCategory, AppListItem, SectionCard } from '~/server/api/v1/types';
import type { Device } from '~/lib/taxonomy';
import { boardSlugs } from './jobs';

/** The leaders of every job with their price, rating and use, in one list call. */
export async function boardApps(
  categories: readonly AppCategory[],
): Promise<Map<string, AppListItem>> {
  const slugs = boardSlugs(categories);
  if (slugs.length === 0) return new Map();
  const r = await api.listApps({ slugs, limit: 100, facets: false });
  return new Map(r.data.items.map((a) => [a.slug, a]));
}

/**
 * One attributed section per app (on `device`), preferring the section type the app's category
 * usually renders. Only apps whose category renders a section are asked about, all of them in
 * one listSectionsByApps call (one query), six candidates each.
 */
export async function sectionPerApp(
  apps: readonly AppListItem[],
  device: Device,
  surfaceOf: (app: AppListItem) => string | null | undefined,
): Promise<Map<string, SectionCard>> {
  const out = new Map<string, SectionCard>();
  const asked = apps.filter((a) => surfaceOf(a));
  if (asked.length === 0) return out;
  const r = await api.listSectionsByApps({
    apps: asked.map((a) => a.slug),
    device,
    per_app: 6,
  });
  const sectionsOf = new Map(r.data.items.map((i) => [i.app_slug, i.sections]));
  for (const a of asked) {
    const items = sectionsOf.get(a.slug) ?? [];
    const surface = surfaceOf(a);
    const pick = items.find((s) => s.type.slug === surface) ?? items[0];
    if (pick) out.set(a.slug, pick);
  }
  return out;
}
