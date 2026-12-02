/**
 * Hand-picked home/desktop captures per theme, so catalogue tiles are not sale-led first screens.
 * Replacing previews is idempotent. Does not change /stores order.
 */
import catalog from '../../data/curation/theme-leads.json' with { type: 'json' };

export type ThemeLeadShot = {
  domain: string;
  id: number;
  r2: string;
  width: number;
  height: number;
  captured_at: string | null;
  page_type?: string;
  device?: string;
};

const leads = (catalog as { leads: Record<string, ThemeLeadShot[]> }).leads;
const avoid = new Set((catalog as { avoid: string[] }).avoid);
const storePreviews =
  (catalog as unknown as { storePreviews?: Record<string, ThemeLeadShot> }).storePreviews ?? {};

export const THEME_LEADS = leads;
export const THEME_LEAD_AVOID = avoid;
export const THEME_STORE_PREVIEWS = storePreviews;

type Thumb = {
  id: number;
  page_type: string;
  device: string;
  is_placeholder: boolean;
  captured_at: string | null;
  image: { src: string; width: number; height: number; is_placeholder: boolean };
};

type ThemeListish = {
  slug?: string;
  previews?: Thumb[];
};

type CuratedStore = {
  store: { domain: string };
  pages?: unknown;
};

function mediaSrc(r2: string, sampleSrc?: string): string {
  const clean = r2.replace(/^\/+/, '');
  if (sampleSrc && sampleSrc.startsWith('http')) {
    const origin = sampleSrc.split('/media/')[0];
    if (origin) return `${origin}/media/${clean}`;
  }
  return `/media/${clean}`;
}

export function applyStorePreview<T extends { domain?: string; preview?: Thumb | null }>(
  item: T,
): T {
  const domain = item.domain;
  const ov = domain ? storePreviews[domain] : undefined;
  if (!ov) return item;
  const sample = item.preview?.image?.src;
  return {
    ...item,
    preview: {
      id: ov.id,
      page_type: ov.page_type ?? 'collection',
      device: ov.device ?? 'desktop',
      is_placeholder: false,
      captured_at: ov.captured_at ?? null,
      image: {
        src: mediaSrc(ov.r2, sample),
        width: ov.width,
        height: ov.height,
        is_placeholder: false,
      },
    },
  };
}

export function leadThumbs(slug: string, sampleSrc?: string): Thumb[] {
  return (leads[slug] ?? []).map((s) => ({
    id: s.id,
    page_type: s.page_type ?? 'home',
    device: s.device ?? 'desktop',
    is_placeholder: false,
    captured_at: s.captured_at,
    image: {
      src: mediaSrc(s.r2, sampleSrc),
      width: s.width,
      height: s.height,
      is_placeholder: false,
    },
  }));
}

export function leadRank(slug: string, domain: string): number {
  const i = (leads[slug] ?? []).findIndex((s) => s.domain === domain);
  return i === -1 ? 1000 : i;
}

export function isAvoidedLead(domain: string): boolean {
  return avoid.has(domain);
}

function applyThemeListItem<T extends ThemeListish>(theme: T): T {
  const slug = theme.slug;
  if (!slug || !leads[slug]?.length) return theme;
  const sample = theme.previews?.find((p) => p.image?.src)?.image.src;
  return { ...theme, previews: leadThumbs(slug, sample) };
}

function applyCuratedStores<T extends CuratedStore>(slug: string, stores: T[]): T[] {
  const preferred = leads[slug] ?? [];
  const leadSet = new Set(preferred.map((s) => s.domain));
  const filtered = stores.filter((s) => !avoid.has(s.store.domain) || leadSet.has(s.store.domain));
  return filtered.sort((a, b) => {
    const ra = leadRank(slug, a.store.domain);
    const rb = leadRank(slug, b.store.domain);
    if (ra !== rb) return ra - rb;
    return 0;
  });
}

type StoreListish = { domain?: string };

function applyThemeStoreGallery<T extends StoreListish>(slug: string, items: T[]): T[] {
  const preferred = leads[slug] ?? [];
  const leadSet = new Set(preferred.map((s) => s.domain));
  return items
    .filter(
      (s) =>
        !s.domain ||
        !avoid.has(s.domain) ||
        leadSet.has(s.domain) ||
        Boolean(s.domain && storePreviews[s.domain]),
    )
    .sort((a, b) => {
      const ra = leadRank(slug, a.domain ?? '');
      const rb = leadRank(slug, b.domain ?? '');
      return ra - rb;
    })
    .map((s) => applyStorePreview(s));
}

/** Apply lead captures to listThemes / getTheme, hide/reorder sale-led tiles on a theme's store gallery, and run getStore similar through the same avoid/preview lists. Idempotent. The /stores catalogue order is handled separately in stores-catalog.ts. */
export function applyThemeLeadCuration(method: string, payload: unknown, input?: unknown): unknown {
  if (!payload || typeof payload !== 'object') return payload;
  const root = payload as Record<string, unknown>;
  const data = (root.data ?? root) as Record<string, unknown> | undefined;
  if (!data || typeof data !== 'object') return payload;

  const themeSlug =
    input && typeof input === 'object' && 'theme' in input
      ? String((input as { theme?: unknown }).theme ?? '')
          .trim()
          .toLowerCase()
      : '';
  if (method === 'listStores' && themeSlug && Array.isArray(data.items)) {
    const items = applyThemeStoreGallery(themeSlug, data.items as StoreListish[]);
    if (root.data && typeof root.data === 'object') {
      return { ...root, data: { ...(root.data as object), items } };
    }
    return { ...root, items };
  }

  if (method === 'listThemes' && Array.isArray(data.items)) {
    const items = (data.items as ThemeListish[]).map(applyThemeListItem);
    if (root.data && typeof root.data === 'object') {
      return { ...root, data: { ...(root.data as object), items } };
    }
    return { ...root, items };
  }

  if (method === 'getStore' && Array.isArray(data.similar)) {
    const similar = (data.similar as { store?: StoreListish & { preview?: Thumb | null } }[])
      .filter((s) => {
        const domain = s.store?.domain;
        if (!domain) return true;
        return !avoid.has(domain) || Boolean(storePreviews[domain]);
      })
      .map((s) => (s.store ? { ...s, store: applyStorePreview(s.store) } : s));
    const next = { ...data, similar };
    if (root.data && typeof root.data === 'object') {
      return { ...root, data: next };
    }
    return { ...root, ...next };
  }

  if (method === 'getTheme') {
    const theme = data.theme as ThemeListish | undefined;
    const slug = theme?.slug;
    if (!slug) return payload;
    const next: Record<string, unknown> = {
      ...data,
      theme: applyThemeListItem(theme),
    };
    if (Array.isArray(data.curated_stores)) {
      next.curated_stores = applyCuratedStores(slug, data.curated_stores as CuratedStore[]);
    }
    if (Array.isArray(data.similar)) {
      next.similar = (data.similar as { theme: ThemeListish }[]).map((s) => ({
        ...s,
        theme: applyThemeListItem(s.theme),
      }));
    }
    if (root.data && typeof root.data === 'object') {
      return { ...root, data: next };
    }
    return { ...root, ...next };
  }

  return payload;
}
