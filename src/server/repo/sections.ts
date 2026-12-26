/** Sections library: filtered list with facets, section types, section and screenshot detail. */
import { SECTION_GROUPS, SECTION_TYPES, type SectionType } from '../../lib/taxonomy.ts';
import type { Ctx } from '../api/v1/context.ts';
import { notFound } from '../api/v1/errors.ts';
import { hrefs } from '../api/v1/hrefs.ts';
import { decodeCursor, encodeCursor } from '../api/v1/pagination.ts';
import type { Facet, ScreenshotDetail, SectionCard } from '../api/v1/schemas/common.ts';
import type {
  ListSectionsOutput,
  SectionDetail,
  SectionTypeDetail,
  SectionTypeInfo,
} from '../api/v1/schemas/sections.ts';
import type { SqlValue } from '../db/types.ts';
import { normalizeDomain } from '../lib/slug.ts';
import { categoriesForSection } from './apps.ts';
import { resolveAppId } from './stores.ts';
import { jsonIds, pageTypeRef, sectionTypeRef } from './refs.ts';
import { hasQualityFlags, SECTION_VISIBLE } from './quality.ts';
import { HIDDEN_SECTION_IDS, LEAD_SECTION_IDS } from '../../lib/section-leads.ts';
import {
  rankedCardsSql,
  screenshotDetails,
  sectionCards,
  toSectionCard,
  type RankedCardCols,
  type SectionCardRow,
} from './visual.ts';

export interface SectionFilters {
  type?: SectionType | undefined;
  group?: string | undefined;
  page_type?: string | undefined;
  device?: string | undefined;
  themeId?: number | null | undefined;
  appId?: number | null | undefined;
  storeId?: number | null | undefined;
  category?: string | undefined;
  ids?: readonly number[] | undefined;
}
type Key = keyof SectionFilters;

/** WHERE on `sections s` joined to `stores st` (active). Null ids mean "unknown → no rows". */
function sectionWhere(f: SectionFilters, omit: readonly Key[] = [], hideHidden = false) {
  const where = ['s.is_current = 1', 's.is_placeholder = 0'];
  if (hideHidden) where.push(SECTION_VISIBLE);
  const params: SqlValue[] = [];
  const add = (key: Key, sql: string, value: SqlValue | undefined | null) => {
    if (f[key] === undefined || omit.includes(key)) return;
    if (value === null) {
      where.push('0');
      return;
    }
    where.push(sql);
    params.push(value ?? null);
  };
  add('type', 's.section_type = ?', f.type);
  add('group', 's.section_type IN (SELECT slug FROM section_types WHERE group_slug = ?)', f.group);
  add('page_type', 's.page_type = ?', f.page_type);
  add('device', 's.device = ?', f.device);
  add('themeId', 's.theme_id = ?', f.themeId);
  add('appId', 's.app_id = ?', f.appId);
  add('storeId', 's.store_id = ?', f.storeId);
  add('category', 'st.category_slug = ?', f.category);
  if (f.ids) add('ids', 's.id IN (SELECT value FROM json_each(?))', jsonIds(f.ids));
  return { sql: where.join(' AND '), params };
}

const FROM = "FROM sections s JOIN stores st ON st.id = s.store_id AND st.status = 'active'";

/** One crop per store per type, so a no-device list does not pair a store's desktop and mobile. */
function uniqueStoreTypeSql(order: string, whereSql: string): string {
  return ` AND s.id IN (SELECT id FROM (SELECT s.id AS id, ROW_NUMBER() OVER (PARTITION BY s.store_id, s.section_type ORDER BY ${order}) AS rn ${FROM} WHERE ${whereSql}) u WHERE u.rn = 1)`;
}

/** Hand-hidden crops (section-leads.json). Inlined so callers do not grow bind lists. */
const HIDDEN_ID_SQL = HIDDEN_SECTION_IDS.size
  ? ` AND s.id NOT IN (${[...HIDDEN_SECTION_IDS].join(',')})`
  : '';

type Count = { value: string; count: number };

function shapeFacets(
  types: Count[],
  groups: Count[],
  pages: Count[],
  devices: Count[],
  themes: Facet[],
  apps: Facet[],
  categories: Facet[],
): ListSectionsOutput['facets'] {
  const ordered = <T extends { slug: string; name: string }>(vocab: readonly T[], rows: Count[]) =>
    vocab.flatMap((v): Facet[] => {
      const hit = rows.find((r) => r.value === v.slug);
      return hit ? [{ value: v.slug, label: v.name, count: hit.count }] : [];
    });
  return {
    types: ordered(SECTION_TYPES, types),
    groups: ordered(SECTION_GROUPS, groups),
    page_types: pages.map((p) => ({
      value: p.value,
      label: pageTypeRef(p.value).name,
      count: p.count,
    })),
    devices: ['desktop', 'mobile'].flatMap((d) => {
      const hit = devices.find((x) => x.value === d);
      return hit
        ? [{ value: d, label: d === 'desktop' ? 'Desktop' : 'Mobile', count: hit.count }]
        : [];
    }),
    themes,
    apps,
    categories,
  };
}

/** Precomputed counts cover the unfiltered library and a single type filter. */
function facetScope(f: SectionFilters): string | null {
  if (
    f.group !== undefined ||
    f.page_type !== undefined ||
    f.device !== undefined ||
    f.themeId !== undefined ||
    f.appId !== undefined ||
    f.storeId !== undefined ||
    f.category !== undefined ||
    f.ids !== undefined
  )
    return null;
  return f.type ?? '';
}

async function precomputedFacets(
  ctx: Ctx,
  scope: string,
): Promise<ListSectionsOutput['facets'] | null> {
  type Row = { facet: string; value: string; label: string; count: number };
  let rows: Row[];
  try {
    rows = await ctx.db.all<Row>(
      `SELECT facet, value, label, count FROM section_facet_counts WHERE scope = ?`,
      [scope],
    );
  } catch {
    return null;
  }
  if (rows.length === 0) return null;
  const of = (facet: string) => rows.filter((r) => r.facet === facet);
  return shapeFacets(
    of('type').map((r) => ({ value: r.value, count: r.count })),
    of('group').map((r) => ({ value: r.value, count: r.count })),
    of('page_type').map((r) => ({ value: r.value, count: r.count })),
    of('device').map((r) => ({ value: r.value, count: r.count })),
    of('theme').map((r) => ({ value: r.value, label: r.label, count: r.count })),
    of('app').map((r) => ({ value: r.value, label: r.label, count: r.count })),
    [],
  );
}

async function sectionFacets(
  ctx: Ctx,
  f: SectionFilters,
  hideHidden = false,
  onePerStore = false,
): Promise<ListSectionsOutput['facets']> {
  const scope = hideHidden ? null : facetScope(f);
  if (scope !== null) {
    const pre = await precomputedFacets(ctx, scope);
    if (pre) return pre;
  }
  // A count is the length of the list that choosing it leads to.
  const n = onePerStore ? "COUNT(DISTINCT s.store_id || ':' || s.section_type)" : 'COUNT(*)';
  const runSql = (omit: Key[], sql: (where: string) => string) => {
    const w = sectionWhere(f, omit, hideHidden);
    // The same crops as the list, so no filter leads to an empty page.
    return { sql: sql(`${w.sql}${HIDDEN_ID_SQL}`), params: w.params };
  };
  const [types, groups, pages, devices, themes, apps, categories] = (await ctx.db.allBatch([
    runSql(
      ['type', 'group'],
      (w) =>
        `SELECT s.section_type AS value, ${n} AS count ${FROM} WHERE ${w} GROUP BY s.section_type`,
    ),
    runSql(
      ['type', 'group'],
      (w) => `SELECT ty.group_slug AS value, ${n} AS count ${FROM}
        JOIN section_types ty ON ty.slug = s.section_type WHERE ${w} GROUP BY ty.group_slug`,
    ),
    runSql(
      ['page_type'],
      (w) => `SELECT s.page_type AS value, ${n} AS count ${FROM} WHERE ${w} GROUP BY s.page_type`,
    ),
    runSql(
      ['device'],
      (w) => `SELECT s.device AS value, ${n} AS count ${FROM} WHERE ${w} GROUP BY s.device`,
    ),
    runSql(
      ['themeId'],
      (w) => `SELECT t.slug AS value, t.name AS label, ${n} AS count ${FROM}
        JOIN themes t ON t.id = s.theme_id WHERE ${w}
        GROUP BY t.id ORDER BY count DESC, t.name LIMIT 30`,
    ),
    runSql(
      ['appId'],
      (w) => `SELECT a.slug AS value, a.short_name AS label, ${n} AS count ${FROM}
        JOIN apps a ON a.id = s.app_id WHERE ${w}
        GROUP BY a.id ORDER BY count DESC, a.short_name LIMIT 30`,
    ),
    runSql(
      ['category'],
      (w) => `SELECT sc.slug AS value, sc.name AS label, ${n} AS count ${FROM}
        JOIN store_categories sc ON sc.slug = st.category_slug WHERE ${w}
        GROUP BY sc.slug ORDER BY sc.name`,
    ),
  ])) as [Count[], Count[], Count[], Count[], Facet[], Facet[], Facet[]];
  return shapeFacets(types, groups, pages, devices, themes, apps, categories);
}

/**
 * "Mixed" library order: a stable shuffle (Knuth multiplicative hash of the id) so browsing
 * interleaves stores and pages instead of walking one page at a time. Same order every request;
 * keyset-paginated on (mix, id).
 */
const MIX_SQL = '((s.id * 2654435761) % 4294967296)';
const mixOf = (id: number) => Number((BigInt(id) * 2654435761n) % 4294967296n);

/**
 * Library ("mixed") order leads with what browses well: visually rich sections before thin
 * utility strips, desktop before mobile, then a stable shuffle so stores interleave.
 */
const THIN_TYPES = [
  'announcement-bar',
  'breadcrumbs',
  'header',
  'filters',
  'shipping-bar',
  'trust-badges',
  'logo-list',
];
const THIN_SQL = `s.section_type IN (${THIN_TYPES.map((t) => `'${t}'`).join(', ')})`;
const TIER_SQL = `((CASE WHEN ${THIN_SQL} THEN 2 ELSE 0 END) + (CASE WHEN s.device = 'mobile' THEN 1 ELSE 0 END))`;
const tierOf = (type: string, device: string) =>
  (THIN_TYPES.includes(type) ? 2 : 0) + (device === 'mobile' ? 1 : 0);

/** A band or a sliver where a picture is expected: a hero 90 pixels tall, an empty text strip. */
const SLIVER_SQL = `(NOT ${THIN_SQL}
  AND (s.height < 200 OR COALESCE(s.w, CASE s.device WHEN 'mobile' THEN 390 ELSE 1440 END) > 4.2 * s.height))`;
/**
 * What a list opens with: crops chosen by eye, then featured ones; slivers go last. A chosen id
 * counts only while it is still a picture, since a new capture can give the id to a thin bar.
 */
const RANK_SQL = `(COALESCE(s.is_featured, 0) - 2 * ${SLIVER_SQL}${
  LEAD_SECTION_IDS.size
    ? ` + 4 * (s.id IN (${[...LEAD_SECTION_IDS].join(',')}) AND NOT ${THIN_SQL} AND NOT ${SLIVER_SQL})`
    : ''
})`;
const SCORE_SQL = 'COALESCE(s.design_score, 0)';
/** The mixed order when the design columns exist, forwards, backwards and as a key to seek on. */
const BROWSE = {
  order: `${RANK_SQL} DESC, ${TIER_SQL}, ${SCORE_SQL} DESC, ${MIX_SQL}, s.id`,
  reverse: `${RANK_SQL}, ${TIER_SQL} DESC, ${SCORE_SQL}, ${MIX_SQL} DESC, s.id DESC`,
  // DESC keys are stored as negatives, so one ascending tuple comparison works.
  key: `((0 - ${RANK_SQL}), ${TIER_SQL}, (0 - ${SCORE_SQL}), ${MIX_SQL}, s.id)`,
} as const;
/** The values of `BROWSE.key` for one section. */
async function browseKey(ctx: Ctx, id: number): Promise<number[]> {
  const self = await ctx.db.first<{ rank: number; tier: number; score: number }>(
    `SELECT ${RANK_SQL} AS rank, ${TIER_SQL} AS tier, ${SCORE_SQL} AS score
     FROM sections s WHERE s.id = ?`,
    [id],
  );
  return [-(self?.rank ?? 0), self?.tier ?? 0, -(self?.score ?? 0), mixOf(id), id];
}

export interface ListSectionsParams {
  type?: SectionType | undefined;
  group?: string | undefined;
  page_type?: string | undefined;
  device?: string | undefined;
  theme?: string | undefined;
  app?: string | undefined;
  store?: string | undefined;
  category?: string | undefined;
  ids?: readonly number[] | undefined;
  sort?: 'id' | 'mixed' | undefined;
  cursor?: string | undefined;
  limit: number;
  /** false: items and pagination only (no facet counts, no section_type info). */
  facets?: boolean | undefined;
  /** One crop per store and type with a device filter too. */
  one_per_store?: boolean | undefined;
}

/** ORDER BY for each list sort (aliases s, st); every key ends on the unique id. */
const SECTION_ORDER = {
  id: 's.id',
  mixed: `${TIER_SQL}, ${MIX_SQL}, s.id`,
} as const;

/** Facets left out on request (`facets: false`): the same shape, nothing counted. */
const noFacets = (): ListSectionsOutput['facets'] => ({
  types: [],
  groups: [],
  page_types: [],
  devices: [],
  themes: [],
  apps: [],
  categories: [],
});

/** Totals for unfiltered / type-only lists, from precomputed tables. Null → caller COUNTs. */
async function precomputedTotal(ctx: Ctx, f: SectionFilters): Promise<number | null> {
  const scope = facetScope(f);
  if (scope === null) return null;
  try {
    if (scope === '') {
      const row = await ctx.db.first<{ n: number | null }>(
        'SELECT SUM(n) AS n FROM section_type_stats',
      );
      return row?.n ?? null;
    }
    const row = await ctx.db.first<{ n: number }>(
      'SELECT n FROM section_type_stats WHERE section_type = ?',
      [scope],
    );
    if (row) return row.n;
    const facet = await ctx.db.first<{ count: number }>(
      "SELECT count FROM section_facet_counts WHERE scope = ? AND facet = 'type' AND value = ?",
      [scope, scope],
    );
    return facet?.count ?? null;
  } catch {
    return null;
  }
}

export async function listSections(ctx: Ctx, p: ListSectionsParams) {
  const f: SectionFilters = {
    type: p.type,
    group: p.group,
    page_type: p.page_type,
    device: p.device,
    category: p.category,
    ids: p.ids,
  };
  if (p.theme) {
    const t = await ctx.db.first<{ id: number }>(
      "SELECT id FROM themes WHERE slug = ? AND status = 'active'",
      [p.theme],
    );
    f.themeId = t?.id ?? null;
  }
  if (p.app) f.appId = await resolveAppId(ctx, p.app);
  if (p.store) {
    const domain = normalizeDomain(p.store);
    const s = domain
      ? await ctx.db.first<{ id: number }>(
          "SELECT id FROM stores WHERE domain = ? AND status = 'active'",
          [domain],
        )
      : null;
    f.storeId = s?.id ?? null;
  }
  const quality = await hasQualityFlags(ctx);
  const w = sectionWhere(f, [], quality);
  const mixed = p.sort === 'mixed';
  const mixOrder = quality ? BROWSE.order : SECTION_ORDER.mixed;
  const seek = p.cursor ? decodeCursor(p.cursor, mixed ? (quality ? 5 : 3) : 1) : null;
  let seekSql = '';
  const seekParams: SqlValue[] = [];
  if (seek && mixed && quality) {
    seekSql = ` AND ${BROWSE.key} > (?, ?, ?, ?, ?)`;
    seekParams.push(...seek);
  } else if (seek && mixed) {
    seekSql = ` AND (${TIER_SQL}, ${MIX_SQL}, s.id) > (?, ?, ?)`;
    seekParams.push(...seek);
  } else if (seek) {
    seekSql = ' AND s.id > ?';
    seekParams.push(...seek);
  }
  // With no device filter, keep one crop per store per type (desktop / featured
  // first) so the first fold isn't the same store's desktop and mobile side by side.
  const uniqueOrder = mixed ? mixOrder : 's.id';
  const listed = `${w.sql}${HIDDEN_ID_SQL}`;
  const unique = (!p.device || p.one_per_store) && !p.ids;
  const uniqueSql = unique ? uniqueStoreTypeSql(uniqueOrder, listed) : '';
  const uniqueParams = unique ? [...w.params] : [];
  const visibleSql = unique ? `${w.sql}${uniqueSql}` : listed;
  const withFacets = p.facets !== false;
  const [items, total, facets, typeInfo] = await Promise.all([
    sectionCards(
      ctx,
      `${visibleSql}${seekSql}`,
      [...w.params, ...uniqueParams, ...seekParams],
      `ORDER BY ${mixed ? mixOrder : SECTION_ORDER.id} LIMIT ${p.limit + 1}`,
    ),
    (async () => {
      // Pagination total must describe the same set as the rows (uniqueness + hides).
      if (uniqueSql || HIDDEN_ID_SQL) {
        return ctx.db.first<{ n: number }>(`SELECT COUNT(*) AS n ${FROM} WHERE ${visibleSql}`, [
          ...w.params,
          ...uniqueParams,
        ]);
      }
      if (quality) {
        return ctx.db.first<{ n: number }>(`SELECT COUNT(*) AS n ${FROM} WHERE ${w.sql}`, w.params);
      }
      const pre = await precomputedTotal(ctx, f);
      if (pre !== null) return { n: pre };
      return ctx.db.first<{ n: number }>(`SELECT COUNT(*) AS n ${FROM} WHERE ${w.sql}`, w.params);
    })(),
    withFacets ? sectionFacets(ctx, f, quality, unique) : Promise.resolve(noFacets()),
    p.type && withFacets ? sectionTypeInfos(ctx, [p.type]) : Promise.resolve([]),
  ]);
  const visible = items.filter((it) => !HIDDEN_SECTION_IDS.has(it.id));
  const page = visible.slice(0, p.limit);
  const last = page[page.length - 1];
  let nextCursor: string | null = null;
  if (items.length > p.limit && last) {
    if (mixed && quality) {
      nextCursor = encodeCursor(await browseKey(ctx, last.id));
    } else {
      nextCursor = encodeCursor(
        mixed ? [tierOf(last.type.slug, last.device), mixOf(last.id), last.id] : [last.id],
      );
    }
  }
  return {
    items: page,
    facets,
    section_type: typeInfo[0] ?? null,
    pagination: {
      limit: p.limit,
      next_cursor: nextCursor,
      total: total?.n ?? 0,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Sections of several apps at once
// ---------------------------------------------------------------------------------------------
export interface ListSectionsByAppsParams {
  apps: readonly string[];
  type?: SectionType | undefined;
  group?: string | undefined;
  page_type?: string | undefined;
  device?: string | undefined;
  sort?: 'id' | 'mixed' | undefined;
  per_app: number;
}

/** App id of the slug or alias `j.value`, as `resolveAppId` resolves it (slug first). */
const APP_ID_OF_SLUG = `COALESCE(
  (SELECT id FROM apps WHERE slug = j.value AND status = 'active'),
  (SELECT app_id FROM app_aliases WHERE slug = j.value))`;

/**
 * For each app, the first `per_app` sections and the total: the same items, order and total as
 * `listSections({ app, ...filters, sort, limit: per_app })`, for many apps in ONE statement (the
 * slugs resolve in a CTE, a window ranks each app's sections). Apps come back in request order;
 * unknown slugs are left out, known apps without a matching section have total 0.
 */
export async function listSectionsByApps(ctx: Ctx, p: ListSectionsByAppsParams) {
  const slugs = [...new Set(p.apps)];
  const quality = await hasQualityFlags(ctx);
  const w = sectionWhere(
    {
      type: p.type,
      group: p.group,
      page_type: p.page_type,
      device: p.device,
    },
    [],
    quality,
  );
  const mixed = (p.sort ?? 'id') === 'mixed';
  const mixOrder = quality ? BROWSE.order : SECTION_ORDER.mixed;
  const order = mixed ? mixOrder : SECTION_ORDER.id;
  const rankedWhere = `${w.sql}${HIDDEN_ID_SQL} AND s.app_id IN (SELECT app_id FROM req)`;
  // Uniqueness is per app (the same set listSections({ app }) would unique).
  const uniqueSql = !p.device
    ? uniqueStoreTypeSql(order, rankedWhere).replaceAll(
        'PARTITION BY s.store_id, s.section_type',
        'PARTITION BY s.app_id, s.store_id, s.section_type',
      )
    : '';
  const ranked = rankedCardsSql('s.app_id', `${rankedWhere}${uniqueSql}`, order);
  const rows = await ctx.db.all<
    { req_slug: string } & Partial<SectionCardRow> & Partial<RankedCardCols>
  >(
    `WITH req AS (
       SELECT j.key AS pos, j.value AS slug, ${APP_ID_OF_SLUG} AS app_id FROM json_each(?) j
     ),
     ranked AS (${ranked})
     SELECT req.slug AS req_slug, ranked.*
     FROM req LEFT JOIN ranked ON ranked.g_key = req.app_id AND ranked.g_rn <= ?
     WHERE req.app_id IS NOT NULL
     ORDER BY req.pos, ranked.g_rn`,
    [jsonIds(slugs), ...w.params, p.per_app],
  );
  const items: Array<{ app_slug: string; total: number; sections: SectionCard[] }> = [];
  for (const r of rows) {
    let item = items[items.length - 1];
    if (item?.app_slug !== r.req_slug) {
      item = { app_slug: r.req_slug, total: r.g_total ?? 0, sections: [] };
      items.push(item);
    }
    // An app without a matching section is one row of NULLs (the LEFT JOIN).
    if (r.id != null) item.sections.push(toSectionCard(r as SectionCardRow, ctx));
  }
  return { items };
}

// ---------------------------------------------------------------------------------------------
// Section types
// ---------------------------------------------------------------------------------------------
type TypeStatRow = {
  section_type: string;
  n: number;
  stores: number;
  themes: number;
  preview_section_id: number | null;
};

/** Stats for `only` types, or every type. Prefers section_type_stats; falls back to a scoped scan. */
async function loadTypeStats(
  ctx: Ctx,
  slugs: readonly string[],
  scoped: boolean,
): Promise<TypeStatRow[]> {
  const inList = 'IN (SELECT value FROM json_each(?))';
  const params = scoped ? [jsonIds(slugs)] : [];
  try {
    const rows = await ctx.db.all<TypeStatRow>(
      scoped
        ? `SELECT section_type, n, stores, themes, preview_section_id
           FROM section_type_stats WHERE section_type ${inList}`
        : 'SELECT section_type, n, stores, themes, preview_section_id FROM section_type_stats',
      params,
    );
    if (rows.length > 0) return rows;
  } catch {
    // Table missing (migration not applied yet).
  }
  const typeFilter = scoped ? `AND s.section_type ${inList}` : '';
  const previewFilter = scoped ? `AND x.section_type ${inList}` : '';
  const [counts, previews] = await Promise.all([
    ctx.db.all<{ section_type: string; n: number; stores: number; themes: number }>(
      `SELECT s.section_type, COUNT(*) AS n, COUNT(DISTINCT s.store_id) AS stores,
         COUNT(DISTINCT s.theme_id) AS themes
       ${FROM} WHERE s.is_current = 1 AND s.is_placeholder = 0 ${typeFilter} GROUP BY s.section_type`,
      params,
    ),
    ctx.db.all<{ section_type: string; id: number }>(
      `SELECT section_type, id FROM (
         SELECT x.section_type, x.id, ROW_NUMBER() OVER (
           PARTITION BY x.section_type ORDER BY x.is_placeholder, x.device, x.store_id, x.id) AS rn
         FROM sections x JOIN stores y ON y.id = x.store_id AND y.status = 'active'
         WHERE x.is_current = 1 AND x.is_placeholder = 0 ${previewFilter}) WHERE rn = 1`,
      params,
    ),
  ]);
  const previewByType = new Map(previews.map((p) => [p.section_type, p.id]));
  return counts.map((c) => ({
    ...c,
    preview_section_id: previewByType.get(c.section_type) ?? null,
  }));
}

export async function sectionTypeInfos(
  ctx: Ctx,
  only?: readonly SectionType[],
): Promise<SectionTypeInfo[]> {
  const types = only ? SECTION_TYPES.filter((t) => only.includes(t.slug)) : SECTION_TYPES;
  const slugs = types.map((t) => t.slug);
  const stats = await loadTypeStats(ctx, slugs, Boolean(only));
  const previewIds = stats
    .map((s) => s.preview_section_id)
    .filter((id): id is number => id != null);
  const previews =
    previewIds.length === 0
      ? []
      : await sectionCards(ctx, 's.id IN (SELECT value FROM json_each(?))', [jsonIds(previewIds)]);
  const byType = new Map(stats.map((s) => [s.section_type, s]));
  return types.map((t) => {
    const ref = sectionTypeRef(t.slug);
    const c = byType.get(t.slug);
    return {
      slug: t.slug,
      name: t.name,
      description: t.description,
      group: ref.group,
      href: hrefs.sectionType(t.slug),
      count: c?.n ?? 0,
      stores: c?.stores ?? 0,
      themes: c?.themes ?? 0,
      pages: [...t.pages],
      app_categories: categoriesForSection(t.slug),
      preview: previews.find((p) => p.type.slug === t.slug) ?? null,
    };
  });
}

/** Up to `per` captured sections of every type, one per store, best looking first. */
async function typeExamples(ctx: Ctx, per: number): Promise<Map<string, SectionCard[]>> {
  const quality = await hasQualityFlags(ctx);
  const order = quality
    ? `${RANK_SQL} DESC, s.device, ${SCORE_SQL} DESC, ${MIX_SQL}`
    : `s.device, ${MIX_SQL}`;
  const visible = quality ? ` AND ${SECTION_VISIBLE}` : '';
  // Rank bare ids first (one per store, then per type) and only then join the card columns.
  const cards = await sectionCards(
    ctx,
    `s.id IN (SELECT id FROM (
       SELECT id, ROW_NUMBER() OVER (PARTITION BY type ORDER BY rn) AS place FROM (
         SELECT s.id AS id, s.section_type AS type,
           ROW_NUMBER() OVER (PARTITION BY s.section_type ORDER BY ${order}) AS rn,
           ROW_NUMBER() OVER (PARTITION BY s.section_type, s.store_id ORDER BY ${order}) AS nth
         ${FROM} WHERE s.is_current = 1 AND s.is_placeholder = 0${visible}${HIDDEN_ID_SQL}
       ) WHERE nth = 1
     ) WHERE place <= ?)`,
    [per],
    `ORDER BY s.section_type, ${order}`,
  );
  const out = new Map<string, SectionCard[]>();
  for (const c of cards) out.set(c.type.slug, [...(out.get(c.type.slug) ?? []), c]);
  return out;
}

export async function listSectionTypes(ctx: Ctx, examples = 0) {
  const visible = (await hasQualityFlags(ctx)) ? ` AND ${SECTION_VISIBLE}` : '';
  const [infos, crops, stores] = await Promise.all([
    sectionTypeInfos(ctx),
    examples > 0 ? typeExamples(ctx, examples) : null,
    // Exactly what a list of one type shows: one crop per store, without the hidden ones.
    ctx.db.all<{ type: string; n: number }>(
      `SELECT s.section_type AS type, COUNT(DISTINCT s.store_id) AS n ${FROM}
       WHERE s.is_current = 1 AND s.is_placeholder = 0${visible}${HIDDEN_ID_SQL}
       GROUP BY s.section_type`,
    ),
  ]);
  const shown = new Map(stores.map((r) => [r.type, r.n]));
  // Types with no captured sections (e.g. cart-only ones, since carts are not captured) are left
  // out so browsing never leads to an empty page.
  const items = infos
    .flatMap((i) => {
      const n = shown.get(i.slug) ?? 0;
      return n > 0 ? [{ ...i, stores: n }] : [];
    })
    .map((i) => (crops ? { ...i, examples: crops.get(i.slug) ?? [] } : i));
  return {
    items,
    groups: SECTION_GROUPS.map((g) => ({
      slug: g.slug,
      name: g.name,
      count: items.filter((i) => i.group.slug === g.slug).reduce((sum, i) => sum + i.count, 0),
    })),
  };
}

/** Middle value of weighted rows (value, times seen). */
function weightedMedian(rows: ReadonlyArray<{ value: number; n: number }>): number {
  const sorted = [...rows].sort((a, b) => a.value - b.value);
  const total = sorted.reduce((sum, r) => sum + r.n, 0);
  let seen = 0;
  for (const r of sorted) {
    seen += r.n;
    if (seen * 2 >= total) return r.value;
  }
  return 0;
}

/**
 * What the captures of one type have in common: heights, how many pages have it, its usual place
 * and its neighbors. Three statements on top of the type's own info. Desktop captures only for
 * the page facts, so a page is counted once.
 */
export async function getSectionTypeDetail(
  ctx: Ctx,
  type: SectionType,
): Promise<SectionTypeDetail> {
  const real = 's.is_current = 1 AND s.is_placeholder = 0';
  const [infos, heights, places, pages] = await Promise.all([
    sectionTypeInfos(ctx, [type]),
    ctx.db.all<{ device: 'desktop' | 'mobile'; n: number; p25: number; p50: number; p75: number }>(
      `SELECT device, n,
         MAX(CASE WHEN rn = (n + 3) / 4 THEN height END) AS p25,
         MAX(CASE WHEN rn = (n + 1) / 2 THEN height END) AS p50,
         MAX(CASE WHEN rn = (3 * n + 3) / 4 THEN height END) AS p75
       FROM (
         SELECT s.device, s.height,
           ROW_NUMBER() OVER (PARTITION BY s.device ORDER BY s.height) AS rn,
           COUNT(*) OVER (PARTITION BY s.device) AS n
         ${FROM} WHERE ${real} AND s.section_type = ?
       ) GROUP BY device ORDER BY device`,
      [type],
    ),
    ctx.db.all<{
      page_type: string;
      pos: number;
      total: number;
      above: string | null;
      below: string | null;
      n: number;
      shots: number;
    }>(
      `SELECT page_type, pos, total, above, below, COUNT(*) AS n, SUM(nth = 1) AS shots FROM (
         SELECT page_type, section_type,
           ROW_NUMBER() OVER (PARTITION BY screenshot_id ORDER BY order_index, id) AS pos,
           ROW_NUMBER() OVER (PARTITION BY screenshot_id, section_type ORDER BY order_index, id) AS nth,
           COUNT(*) OVER (PARTITION BY screenshot_id) AS total,
           LAG(section_type) OVER (PARTITION BY screenshot_id ORDER BY order_index, id) AS above,
           LEAD(section_type) OVER (PARTITION BY screenshot_id ORDER BY order_index, id) AS below
         FROM sections WHERE screenshot_id IN (
           SELECT s.screenshot_id ${FROM}
           WHERE ${real} AND s.section_type = ? AND s.device = 'desktop')
       ) WHERE section_type = ?
       GROUP BY page_type, pos, total, above, below`,
      [type, type],
    ),
    ctx.db.all<{ page_type: string; n: number }>(
      `SELECT sh.page_type, COUNT(*) AS n FROM screenshots sh
       JOIN stores st ON st.id = sh.store_id AND st.status = 'active'
       WHERE sh.is_current = 1 AND sh.is_placeholder = 0 AND sh.device = 'desktop'
       GROUP BY sh.page_type`,
    ),
  ]);
  const info = infos[0];
  if (!info || info.count === 0) throw notFound(`Section type ${type}`);

  const neighbors = (key: 'above' | 'below') => {
    const counts = new Map<string, number>();
    for (const r of places) {
      const slug = r[key];
      if (slug && slug !== type) counts.set(slug, (counts.get(slug) ?? 0) + r.n);
    }
    return [...counts]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 5)
      .map(([slug, count]) => ({ type: sectionTypeRef(slug), count }));
  };
  const byPage = [...new Set(places.map((r) => r.page_type))].map((page) => {
    const rows = places.filter((r) => r.page_type === page);
    return {
      page_type: pageTypeRef(page).slug,
      captured: pages.find((p) => p.page_type === page)?.n ?? 0,
      with_section: rows.reduce((sum, r) => sum + r.shots, 0),
      position: weightedMedian(rows.map((r) => ({ value: r.pos, n: r.n }))),
      of: weightedMedian(rows.map((r) => ({ value: r.total, n: r.n }))),
    };
  });
  return {
    section_type: info,
    devices: heights.map((h) => ({
      device: h.device,
      count: h.n,
      height: { p25: h.p25, p50: h.p50, p75: h.p75 },
    })),
    pages: byPage.sort((a, b) => b.with_section - a.with_section),
    before: neighbors('above'),
    after: neighbors('below'),
  };
}

// ---------------------------------------------------------------------------------------------
// Detail
// ---------------------------------------------------------------------------------------------
export async function getScreenshot(ctx: Ctx, id: number): Promise<ScreenshotDetail> {
  const shot = (await screenshotDetails(ctx, [id])).get(id);
  if (!shot) throw notFound(`Screenshot ${id}`);
  return shot;
}

export async function getSectionDetail(ctx: Ctx, id: number): Promise<SectionDetail> {
  const [card] = await sectionCards(ctx, 's.id = ?', [id]);
  if (!card) throw notFound(`Section ${id}`);
  const raw = await ctx.db.first<{
    store_id: number;
    theme_id: number | null;
    app_id: number | null;
  }>('SELECT store_id, theme_id, app_id FROM sections WHERE id = ?', [id]);
  const [screenshot, more, inType] = await Promise.all([
    getScreenshot(ctx, card.screenshot.id),
    sectionCards(
      ctx,
      `s.section_type = ? AND s.id <> ? AND s.is_current = 1 AND s.is_placeholder = 0 AND s.store_id <> ?${(await hasQualityFlags(ctx)) ? ` AND ${SECTION_VISIBLE}` : ''}`,
      // Placeholders in the ORDER BY bind after the WHERE ones (positional).
      [
        card.type.slug,
        id,
        raw?.store_id ?? 0,
        raw?.app_id ?? null,
        raw?.theme_id ?? null,
        card.device,
      ],
      `ORDER BY (s.app_id IS ?) DESC, (s.theme_id IS ?) DESC, (s.device = ?) DESC,
        st.list_position, s.id LIMIT 48`,
    ),
    typeNeighbours(ctx, card.type.slug, id),
  ]);
  return { section: card, screenshot, more_like_this: dedupeByStore(more), in_type: inType };
}

/** Position of a section within its type in library ("mixed") order, with prev/next links. */
async function typeNeighbours(
  ctx: Ctx,
  type: SectionType,
  id: number,
): Promise<SectionDetail['in_type']> {
  const quality = await hasQualityFlags(ctx);
  const hide = quality ? ` AND ${SECTION_VISIBLE}` : '';
  const base = `s.is_current = 1 AND s.is_placeholder = 0 AND s.section_type = ?${hide}${HIDDEN_ID_SQL}`;
  const { order, reverse, key } = quality
    ? BROWSE
    : {
        order: SECTION_ORDER.mixed,
        reverse: `${TIER_SQL} DESC, ${MIX_SQL} DESC, s.id DESC`,
        key: `(${TIER_SQL}, ${MIX_SQL}, s.id)`,
      };
  const where = `${FROM} WHERE ${base}${uniqueStoreTypeSql(order, base)}`;
  const self = await browseKey(ctx, id);
  const keyVals = quality ? self : [self[1]!, mixOf(id), id];
  const ph = `(${keyVals.map(() => '?').join(', ')})`;
  const row = await ctx.db.first<{
    position: number;
    total: number;
    prev: number | null;
    next: number | null;
  }>(
    `SELECT
       (SELECT COUNT(*) ${where} AND ${key} <= ${ph}) AS position,
       (SELECT COUNT(*) ${where}) AS total,
       (SELECT s.id ${where} AND ${key} < ${ph} ORDER BY ${reverse} LIMIT 1) AS prev,
       (SELECT s.id ${where} AND ${key} > ${ph} ORDER BY ${order} LIMIT 1) AS next`,
    [type, type, ...keyVals, type, type, type, type, ...keyVals, type, type, ...keyVals],
  );
  const link = (n: number | null | undefined) =>
    n == null ? null : { id: n, href: hrefs.section(type, n) };
  return {
    position: row?.position ?? 1,
    total: row?.total ?? 1,
    prev: link(row?.prev),
    next: link(row?.next),
  };
}

/** Keeps the first card per store so "more like this" shows variety. */
function dedupeByStore(cards: SectionCard[]): SectionCard[] {
  const seen = new Set<string>();
  return cards.filter((c) => {
    if (seen.has(c.store.domain)) return false;
    seen.add(c.store.domain);
    return true;
  });
}
