/**
 * Section library curation: swap sale-led type tiles and drop sale-led crops from
 * leading grids. Idempotent. Does not delete data.
 */
import catalog from '../../data/curation/section-leads.json' with { type: 'json' };
import { THEME_LEAD_AVOID } from './theme-leads.ts';

export type SectionTypePreview = {
  id: number;
  domain: string;
  name: string;
  page_type: string;
  device: 'desktop' | 'mobile';
  r2: string;
  width: number;
  height: number;
};

const typePreviews = (catalog as { typePreviews: Record<string, SectionTypePreview> }).typePreviews;
const hideIds = new Set((catalog as { hideSectionIds: number[] }).hideSectionIds);
const leadIds = new Set((catalog as { leadSectionIds: number[] }).leadSectionIds);

/** Below this many stores a section type page is noindex and stays out of the sitemaps. */
export const MIN_TYPE_STORES = 5;

export const SECTION_TYPE_PREVIEWS = typePreviews;
export const HIDDEN_SECTION_IDS = hideIds;
/** Crops chosen by eye that open the mixed library and their type's page. */
export const LEAD_SECTION_IDS = leadIds;

function mediaSrc(r2: string, sampleSrc?: string): string {
  const clean = r2.replace(/^\/+/, '');
  if (sampleSrc && sampleSrc.startsWith('http')) {
    const origin = sampleSrc.split('/media/')[0];
    if (origin) return `${origin}/media/${clean}`;
  }
  return `/media/${clean}`;
}

function applyTypePreview<
  T extends { slug?: string; href?: string; preview?: Record<string, unknown> | null },
>(item: T): T {
  const slug = item.slug;
  const lead = slug ? typePreviews[slug] : undefined;
  if (!lead) return item;
  const existing = (item.preview ?? {}) as Record<string, unknown>;
  const sample =
    existing.crop && typeof existing.crop === 'object'
      ? (existing.crop as { src?: string }).src
      : undefined;
  const sectionHref = `${item.href ?? `/sections/${slug}`}/${lead.id}`;
  const store = (
    existing.store && typeof existing.store === 'object' ? existing.store : {}
  ) as Record<string, unknown>;
  return {
    ...item,
    preview: {
      ...existing,
      id: lead.id,
      page_type: lead.page_type,
      device: lead.device,
      is_placeholder: false,
      href: sectionHref,
      store: {
        ...store,
        domain: lead.domain,
        name: lead.name,
        display_name: lead.name,
      },
      crop: {
        src: mediaSrc(lead.r2, sample),
        width: lead.width,
        height: lead.height,
        is_placeholder: false,
      },
    },
  };
}

/** Apply type-preview swaps and hidden-id filters to listSectionTypes / listSections, and drop hidden or sale-led stores from getSection more_like_this. */
export function applySectionLeadCuration(method: string, payload: unknown): unknown {
  if (!payload || typeof payload !== 'object') return payload;
  const root = payload as Record<string, unknown>;
  const data = (root.data ?? root) as Record<string, unknown> | undefined;
  if (!data || typeof data !== 'object') return payload;

  if (method === 'listSectionTypes' && Array.isArray(data.items)) {
    const items = (data.items as { slug?: string }[]).map(applyTypePreview);
    if (root.data && typeof root.data === 'object') {
      return { ...root, data: { ...(root.data as object), items } };
    }
    return { ...root, items };
  }

  if (method === 'listSections' && Array.isArray(data.items)) {
    const items = (data.items as { id?: number }[]).filter((it) => !hideIds.has(Number(it.id)));
    if (root.data && typeof root.data === 'object') {
      return { ...root, data: { ...(root.data as object), items } };
    }
    return { ...root, items };
  }

  if (method === 'getSection' && Array.isArray(data.more_like_this)) {
    const more = (data.more_like_this as { id?: number; store?: { domain?: string } }[]).filter(
      (it) => {
        if (hideIds.has(Number(it.id))) return false;
        const domain = it.store?.domain;
        if (domain && THEME_LEAD_AVOID.has(domain)) return false;
        return true;
      },
    );
    const next = { ...data, more_like_this: more };
    if (root.data && typeof root.data === 'object') {
      return { ...root, data: next };
    }
    return { ...root, ...next };
  }

  return payload;
}
