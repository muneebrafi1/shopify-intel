/**
 * Data loaders shared by the apps pages. They only compose the in-process API client (no SQL),
 * and keep the number of queries per request small (D1 allows 50 per request on the free plan;
 * `npm run budget:queries` checks the pages).
 */
import { api } from '~/server/api';
import type { AppListItem, SectionCard } from '~/server/api/v1/types';
import type { Device } from '~/lib/taxonomy';
import { MIN_STORES } from './picks';

/**
 * Every app found on at least `min` stores, most used first. Read in pages of 100, the same calls
 * the page cache holds; the default stops where no app can win a pick any more.
 */
export async function usedApps(min = MIN_STORES): Promise<AppListItem[]> {
  const out: AppListItem[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 10; page++) {
    const r = await api.listApps({ limit: 100, sort: 'usage', ...(cursor ? { cursor } : {}) });
    out.push(...r.data.items);
    cursor = r.meta.pagination?.next_cursor ?? undefined;
    if (!cursor || (out.at(-1)?.usage.stores ?? 0) < min) break;
  }
  return out;
}

/** The same apps by job, in the order they came. */
export function byJob(apps: readonly AppListItem[]): Map<string, AppListItem[]> {
  const out = new Map<string, AppListItem[]>();
  for (const a of apps) {
    const slug = a.category?.slug;
    if (slug) out.set(slug, [...(out.get(slug) ?? []), a]);
  }
  return out;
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
