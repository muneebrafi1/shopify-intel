/**
 * /stores catalogue curation: keep Patou, MAAP, and Tracksmith first, then other
 * design-led featured stores, and demote sale-led first screens. Reorders the current
 * page only. Idempotent. Does not change themed or filtered lists.
 */
import catalog from '../../data/curation/stores-catalog.json' with { type: 'json' };
import { applyStorePreview } from './theme-leads.ts';

const leadOrder = (catalog as { leadOrder: string[] }).leadOrder;
const demote = new Set((catalog as { demote: string[] }).demote);
const leadRank = new Map(leadOrder.map((domain, i) => [domain, i]));

type ListInput = {
  theme?: unknown;
  category?: unknown;
  app?: unknown;
  q?: unknown;
  domains?: unknown;
  sort?: unknown;
  scope?: unknown;
  curated?: unknown;
};

function isMainCatalog(input?: unknown): boolean {
  if (!input || typeof input !== 'object') return true;
  const i = input as ListInput;
  if (i.theme || i.category || i.app) return false;
  if (typeof i.q === 'string' && i.q.trim()) return false;
  if (Array.isArray(i.domains) && i.domains.length > 0) return false;
  if (typeof i.domains === 'string' && i.domains.trim()) return false;
  const sort = i.sort == null || i.sort === '' ? 'best' : String(i.sort);
  if (sort !== 'best') return false;
  if (i.curated === false) return false;
  const scope = i.scope == null || i.scope === '' ? 'curated' : String(i.scope);
  if (scope !== 'curated') return false;
  return true;
}

type StoreListish = Parameters<typeof applyStorePreview>[0];

export function applyStoresCatalogCuration(
  method: string,
  payload: unknown,
  input?: unknown,
): unknown {
  if (method !== 'listStores' || !payload || typeof payload !== 'object') return payload;
  const root = payload as Record<string, unknown>;
  const data = (root.data ?? root) as Record<string, unknown> | undefined;
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return payload;
  // Every browse grid (catalogue, category, app filters) shows the hand-picked non-sale
  // capture for stores whose home is a sale banner. Search results keep the raw preview.
  const q = input && typeof input === 'object' ? (input as ListInput).q : undefined;
  const swapped =
    typeof q === 'string' && q.trim()
      ? (data.items as StoreListish[])
      : (data.items as StoreListish[]).map((s) => applyStorePreview(s));
  if (!isMainCatalog(input)) {
    if (root.data && typeof root.data === 'object') {
      return { ...root, data: { ...(root.data as object), items: swapped } };
    }
    return { ...root, items: swapped };
  }
  const items = swapped;
  const leads: StoreListish[] = [];
  const rest: StoreListish[] = [];
  const down: StoreListish[] = [];
  for (const item of items) {
    const domain = item.domain ?? '';
    if (leadRank.has(domain)) leads.push(item);
    else if (demote.has(domain)) down.push(item);
    else rest.push(item);
  }
  leads.sort((a, b) => (leadRank.get(a.domain ?? '') ?? 0) - (leadRank.get(b.domain ?? '') ?? 0));
  const next = [...leads, ...rest, ...down];
  if (root.data && typeof root.data === 'object') {
    return { ...root, data: { ...(root.data as object), items: next } };
  }
  return { ...root, items: next };
}


/** Featured catalogue first, sale-led last; used to rerank search store hits. */
export function storeSearchRank(domain: string): number {
  if (demote.has(domain)) return 2_000 + (leadRank.get(domain) ?? 0);
  if (leadRank.has(domain)) return leadRank.get(domain)!;
  return 1_000;
}

export const SEARCH_LEAD_DOMAINS: readonly string[] = leadOrder;
