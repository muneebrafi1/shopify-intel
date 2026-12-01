/**
 * Refill short similar-stores and more-like-this rails from curated, non-sale neighbours.
 * Uses already-cached listStores / listSections envelopes (theme galleries, category grids,
 * mixed type lists) so a page-cache HIT can still show a healthy rail after hides.
 */
import rails from '../../data/curation/related-rails.json' with { type: 'json' };
import { applyStorePreview, THEME_LEAD_AVOID, THEME_STORE_PREVIEWS } from './theme-leads.ts';
import { HIDDEN_SECTION_IDS } from './section-leads.ts';
import type { SectionCard, SimilarStore, StoreListItem } from '../server/api/v1/types.ts';

const SALE_LED_HOMES = new Set((rails as { saleLedHomes: string[] }).saleLedHomes);

export const SIMILAR_TARGET = 6;
export const MORE_TARGET = 8;

export function isShowableStore(domain: string | undefined | null): boolean {
  if (!domain) return false;
  if (THEME_STORE_PREVIEWS[domain]) return true;
  if (THEME_LEAD_AVOID.has(domain) || SALE_LED_HOMES.has(domain)) return false;
  return true;
}

function asSimilar(store: StoreListItem, themeSlug?: string | null): SimilarStore {
  return {
    store: applyStorePreview(store),
    same_theme: Boolean(themeSlug && store.theme.theme?.slug === themeSlug),
    shared_apps: 0,
  };
}

/** Keep existing (detected) neighbours first, then fill from category+theme, category, theme. */
export function refillSimilarStores(
  existing: SimilarStore[],
  pools: {
    both?: StoreListItem[];
    category?: StoreListItem[];
    theme?: StoreListItem[];
  },
  current: { domain: string; themeSlug?: string | null },
  target = SIMILAR_TARGET,
): SimilarStore[] {
  const kept = existing.filter(
    (s) => isShowableStore(s.store.domain) && s.store.is_curated && s.store.preview,
  );
  const seen = new Set(
    kept
      .map((s) => s.store.domain)
      .filter(Boolean)
      .concat(current.domain),
  );
  const out = [...kept];
  const push = (item: StoreListItem) => {
    if (out.length >= target) return;
    if (!isShowableStore(item.domain) || seen.has(item.domain)) return;
    const store = applyStorePreview(item);
    if (!store.is_curated || !store.preview) return;
    seen.add(item.domain);
    out.push(asSimilar(store, current.themeSlug));
  };
  for (const item of pools.both ?? []) push(item);
  for (const item of pools.category ?? []) push(item);
  for (const item of pools.theme ?? []) push(item);
  return out;
}

/** Keep remaining more_like_this first, then fill from a mixed type list. */
export function refillMoreLikeThis<T extends SectionCard>(
  existing: T[],
  extras: T[],
  current: { id: number; storeDomain: string },
  target = MORE_TARGET,
): T[] {
  const seen = new Set(existing.map((s) => s.id));
  seen.add(current.id);
  const out = [...existing];
  for (const item of extras) {
    if (out.length >= target) break;
    if (seen.has(item.id)) continue;
    if (HIDDEN_SECTION_IDS.has(item.id)) continue;
    const domain = item.store?.domain;
    if (domain === current.storeDomain) continue;
    if (domain && THEME_LEAD_AVOID.has(domain)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}
