/**
 * Comparisons and alternatives.
 *
 * Owner decision (draft): /compare pages exist only for the curated popular pairs in the
 * `comparisons` table (top apps per category, top themes, same-vendor themes; built by the seed
 * and the future ingest), so the site never renders thin long-tail pair pages. Any other pair,
 * even of two valid apps or themes, is a 404 (`not_curated`). Alternatives still list every
 * alternative but say whether a comparison page exists (`compare_available`).
 */
import { listingLines, priceModel, topicGap } from '../../lib/listing.ts';
import { SOURCE_IDS, type Ctx } from '../api/v1/context.ts';
import { ApiError, notFound } from '../api/v1/errors.ts';
import { hrefs } from '../api/v1/hrefs.ts';
import type { AppDetail, AppFacts, AppListItem } from '../api/v1/schemas/apps.ts';
import type {
  Alternatives,
  ComparisonDetail,
  ListAlternativesOutput,
  MatrixRow,
  PriceModel,
} from '../api/v1/schemas/compare.ts';
import type { ThemeDetail } from '../api/v1/schemas/themes.ts';
import {
  alternativeApps,
  appDetails,
  findApp,
  findApps,
  hydrateApps,
  parsePlans,
  type AppFactsRow,
} from './apps.ts';
import { comparisonLinks, comparisonTitle } from './comparisons.ts';
import { APP_REF_COLS, appRef, jsonIds, parseStringArray, type AppRefRow } from './refs.ts';
import { storeRefsByIds } from './stores.ts';
import {
  findTheme,
  findThemes,
  hydrateThemes,
  similarThemes,
  themeDetails,
  type ThemeRow,
} from './themes.ts';

/** Canonical pair slug: alphabetical order. */
export const canonicalPair = (a: string, b: string) => (a < b ? `${a}-vs-${b}` : `${b}-vs-${a}`);

/** Canonical slugs among `slugs` that are curated comparisons of `kind` (one query). */
export async function curatedPairs(
  ctx: Ctx,
  kind: 'app' | 'theme',
  slugs: readonly string[],
): Promise<Set<string>> {
  if (slugs.length === 0) return new Set();
  const rows = await ctx.db.all<{ slug: string }>(
    'SELECT slug FROM comparisons WHERE kind = ? AND slug IN (SELECT value FROM json_each(?))',
    [kind, jsonIds(slugs)],
  );
  return new Set(rows.map((r) => r.slug));
}

/** True when the canonical pair has a /compare page (it is a curated popular pair). */
export async function isCuratedComparison(
  ctx: Ctx,
  kind: 'app' | 'theme',
  canonicalSlug: string,
): Promise<boolean> {
  return (await curatedPairs(ctx, kind, [canonicalSlug])).has(canonicalSlug);
}

type Resolved =
  { kind: 'app'; a: AppFactsRow; b: AppFactsRow } | { kind: 'theme'; a: ThemeRow; b: ThemeRow };

/**
 * Tries every '-vs-' split point (slugs may contain hyphens) and resolves both sides: two
 * queries per split point (apps, themes), and the rows feed the details directly.
 */
async function resolvePair(ctx: Ctx, pair: string): Promise<Resolved> {
  const parts = pair.split('-vs-');
  let mixed = false;
  for (let i = 1; i < parts.length; i++) {
    const left = parts.slice(0, i).join('-vs-');
    const right = parts.slice(i).join('-vs-');
    const [apps, themes] = await Promise.all([
      findApps(ctx, [left, right]),
      findThemes(ctx, [left, right]),
    ]);
    const [appA, appB] = [apps.get(left), apps.get(right)];
    const [themeA, themeB] = [themes.get(left), themes.get(right)];
    if (appA && appB) {
      if (appA.id === appB.id) throw new ApiError('bad_request', 'Pick two different apps');
      return { kind: 'app', a: appA, b: appB };
    }
    if (themeA && themeB) {
      if (themeA.id === themeB.id) throw new ApiError('bad_request', 'Pick two different themes');
      return { kind: 'theme', a: themeA, b: themeB };
    }
    if ((appA && themeB) || (themeA && appB)) mixed = true;
  }
  if (mixed) throw new ApiError('bad_request', 'Compare two apps or two themes, not one of each');
  throw notFound(`Comparison '${pair}'`);
}

// ---------------------------------------------------------------------------------------------
// Matrix
// ---------------------------------------------------------------------------------------------
type Cell = string | number | boolean | null;
const fmtInt = (n: number) => n.toLocaleString('en-US');
const fmtPct = (n: number) => `${(Math.round(n * 1000) / 10).toLocaleString('en-US')}%`;
const display = (v: Cell, fmt?: (x: number) => string): string => {
  if (v === null) return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return fmt ? fmt(v) : fmtInt(v);
  return v;
};

function row(
  key: string,
  label: string,
  a: Cell,
  b: Cell,
  source: string,
  opts: {
    better?: 'higher' | 'lower';
    fmt?: (x: number) => string;
    aDisplay?: string;
    bDisplay?: string;
  } = {},
): MatrixRow {
  let winner: MatrixRow['winner'] = null;
  if (opts.better && typeof a === 'number' && typeof b === 'number') {
    winner = a === b ? 'tie' : (opts.better === 'higher') === a > b ? 'a' : 'b';
  }
  return {
    key,
    label,
    a,
    b,
    a_display: opts.aDisplay ?? display(a, opts.fmt),
    b_display: opts.bDisplay ?? display(b, opts.fmt),
    better: opts.better ?? null,
    winner,
    source,
  };
}

function appMatrix(ctx: Ctx, a: AppDetail, b: AppDetail): MatrixRow[] {
  const store = SOURCE_IDS.appStore;
  const scan = ctx.data.scanSourceId;
  const x = a.app;
  const y = b.app;
  return [
    row('category', 'Category', x.category?.name ?? null, y.category?.name ?? null, store),
    row('developer', 'Developer', x.developer, y.developer, store),
    row('rating', 'Rating', x.rating, y.rating, store, {
      better: 'higher',
      fmt: (n: number) => n.toFixed(1),
    }),
    row('reviews', 'Reviews', x.reviews, y.reviews, store, { better: 'higher' }),
    row('free_plan', 'Free plan', x.pricing.free_plan, y.pricing.free_plan, store),
    row('from_price', 'Paid plans from', x.pricing.from_cents, y.pricing.from_cents, store, {
      better: 'lower',
      fmt: (c: number) => (c === 0 ? 'Free' : `$${(c / 100).toFixed(c % 100 ? 2 : 0)}/mo`),
    }),
    row('trial_days', 'Free trial', x.pricing.trial_days, y.pricing.trial_days, store, {
      fmt: (d: number) => `${d} days`,
    }),
    row('built_for_shopify', 'Built for Shopify', x.built_for_shopify, y.built_for_shopify, store),
    row('launched_on', 'Launched', x.launched_on, y.launched_on, store),
    row('languages', 'Languages', x.languages.length || null, y.languages.length || null, store),
    row('stores', 'Stores', x.usage.stores, y.usage.stores, scan, { better: 'higher' }),
    row('share', 'Share', x.usage.share, y.usage.share, scan, {
      better: 'higher',
      fmt: fmtPct,
    }),
    row(
      'sections',
      'Sections',
      a.seen_on.section_total,
      b.seen_on.section_total,
      SOURCE_IDS.capturePlan,
    ),
  ];
}

function themeMatrix(ctx: Ctx, a: ThemeDetail, b: ThemeDetail): MatrixRow[] {
  const scan = ctx.data.scanSourceId;
  const ed = SOURCE_IDS.editorial;
  const x = a.theme;
  const y = b.theme;
  return [
    row('vendor', 'Vendor', x.vendor, y.vendor, ed),
    row('price', 'Price', x.price.cents, y.price.cents, ed, {
      better: 'lower',
      aDisplay: x.price.label ?? '—',
      bDisplay: y.price.label ?? '—',
    }),
    row('marketplace', 'Sold on', x.marketplace, y.marketplace, ed),
    row('stores', 'Stores', x.usage.stores, y.usage.stores, scan, { better: 'higher' }),
    row('share', 'Share', x.usage.share, y.usage.share, scan, {
      better: 'higher',
      fmt: fmtPct,
    }),
    row('versions', 'Versions', a.versions.length, b.versions.length, scan),
    row('curated', 'Curated stores', x.curated_store_count, y.curated_store_count, scan),
    row(
      'sections',
      'Sections',
      a.sections.total,
      b.sections.total,
      SOURCE_IDS.capturePlan,
    ),
  ];
}

// ---------------------------------------------------------------------------------------------
// Who runs which, and what else they run
// ---------------------------------------------------------------------------------------------
/** Hand-picked stores running each side, per industry (one pass over the curated stores). */
async function industrySplit(ctx: Ctx, kind: 'app' | 'theme', a: number, b: number) {
  const runs =
    kind === 'app'
      ? `EXISTS (SELECT 1 FROM store_apps x WHERE x.store_id = s.id AND x.app_id = ? AND x.removed_at IS NULL)`
      : `(s.current_theme_id IS ? AND s.current_theme_is_custom = 0)`;
  const rows = await ctx.db.all<{
    slug: string | null;
    name: string | null;
    stores: number;
    a: number;
    b: number;
  }>(
    `SELECT c.slug, c.name, COUNT(*) AS stores, SUM(${runs}) AS a, SUM(${runs}) AS b
     FROM stores s LEFT JOIN store_categories c ON c.slug = s.category_slug
     WHERE s.status = 'active' AND s.is_curated = 1
     GROUP BY c.slug ORDER BY stores DESC, c.name`,
    [a, b],
  );
  const sum = (key: 'stores' | 'a' | 'b') => rows.reduce((n, r) => n + r[key], 0);
  return {
    curated: { stores: sum('stores'), a: sum('a'), b: sum('b') },
    industries: rows.flatMap((r) =>
      r.slug && r.name
        ? [
            {
              industry: { slug: r.slug, name: r.name, href: hrefs.storeCategory(r.slug) },
              stores: r.stores,
              a: r.a,
              b: r.b,
            },
          ]
        : [],
    ),
  };
}

/** The apps found most often on either side's stores, weighed by the share of each side. */
async function sharedStack(ctx: Ctx, kind: 'app' | 'theme', a: number, b: number) {
  const from =
    kind === 'app'
      ? { table: 'app_co_installs', side: 'app_id', other: 'other_app_id', stats: 'app_stats' }
      : { table: 'theme_app_usage', side: 'theme_id', other: 'app_id', stats: 'theme_stats' };
  const rows = await ctx.db.all<AppRefRow & { a_stores: number; b_stores: number }>(
    `SELECT u.a_stores, u.b_stores, ${APP_REF_COLS}
     FROM (
       SELECT x.${from.other} AS other_id,
         SUM(CASE WHEN x.${from.side} = ?1 THEN x.store_count ELSE 0 END) AS a_stores,
         SUM(CASE WHEN x.${from.side} = ?2 THEN x.store_count ELSE 0 END) AS b_stores,
         SUM(1.0 * x.store_count / MAX(st.store_count, 1)) AS weight
       FROM ${from.table} x JOIN ${from.stats} st ON st.${from.side} = x.${from.side}
       WHERE x.${from.side} IN (?1, ?2)
       GROUP BY x.${from.other}
     ) u
     JOIN apps a ON a.id = u.other_id AND a.status = 'active'
     LEFT JOIN app_categories ac ON ac.id = a.category_id
     WHERE ${kind === 'app' ? 'a.id NOT IN (?1, ?2)' : '1'}
     ORDER BY u.weight DESC, a.slug LIMIT 10`,
    [a, b],
  );
  return rows.map((r) => ({ app: appRef(r), a_stores: r.a_stores, b_stores: r.b_stores }));
}

const modelOf = (app: AppFacts) =>
  priceModel({
    free_plan: app.pricing.free_plan,
    from_cents: app.pricing.from_cents,
    plans: app.plans,
  });
/** Three feature lines or more: enough to compare the words of two listings. */
const listingOf = (app: Pick<AppFacts, 'tagline' | 'features' | 'plans'>) => ({
  lines: listingLines(app),
  readable: app.features.length >= 3,
});

// ---------------------------------------------------------------------------------------------
// Comparison detail
// ---------------------------------------------------------------------------------------------
export async function getComparison(ctx: Ctx, pair: string): Promise<ComparisonDetail> {
  const resolved = await resolvePair(ctx, pair);
  const slugOf = (side: 'a' | 'b') =>
    resolved.kind === 'app' ? resolved[side].app_slug : resolved[side].slug;
  const canonical = canonicalPair(slugOf('a'), slugOf('b'));
  if (!(await isCuratedComparison(ctx, resolved.kind, canonical))) {
    throw new ApiError(
      'not_found',
      `No comparison page for '${canonical}': only curated popular pairs have one`,
      { details: [{ path: 'pair', message: 'not_curated' }] },
    );
  }
  const base = {
    kind: resolved.kind,
    slug: pair,
    canonical_slug: canonical,
    is_canonical: pair === canonical,
    href: hrefs.compare(canonical),
  };
  const opts = { storesLimit: 12, sectionsLimit: 24 };

  if (resolved.kind === 'app') {
    // Both details in one set of queries, first side alphabetically first.
    const sides = [resolved.a, resolved.b].sort((x, y) => (x.app_slug < y.app_slug ? -1 : 1));
    const [first, second] = [sides[0]!.app_slug, sides[1]!.app_slug];
    const [ida, idb] = [sides[0]!.id, sides[1]!.id];
    const [[a, b], split, stack, shared, related] = await Promise.all([
      appDetails(ctx, sides, opts),
      industrySplit(ctx, 'app', ida, idb),
      sharedStack(ctx, 'app', ida, idb),
      ctx.db.all<{ store_id: number }>(
        `SELECT x.store_id FROM store_apps x
         JOIN store_apps y ON y.store_id = x.store_id AND y.removed_at IS NULL
         JOIN stores s ON s.id = x.store_id AND s.status = 'active'
         WHERE x.app_id = (SELECT id FROM apps WHERE slug = ?) AND y.app_id = (SELECT id FROM apps WHERE slug = ?)
           AND x.removed_at IS NULL
         ORDER BY s.list_position`,
        [first, second],
      ),
      relatedLinks(ctx, 'app', [first, second], canonical),
    ]);
    if (!a || !b) throw notFound(`Comparison '${pair}'`);
    return {
      ...base,
      title: comparisonTitle(a.app.short_name, b.app.short_name),
      apps: { a, b },
      themes: null,
      shared_stores: {
        total: shared.length,
        items: await storeRefsByIds(
          ctx,
          shared.slice(0, 12).map((s) => s.store_id),
        ),
      },
      shared_apps: [],
      matrix: appMatrix(ctx, a, b),
      price_models: { a: modelOf(a.app), b: modelOf(b.app) },
      topics: topicGap(listingOf(a.app), listingOf(b.app)),
      ...split,
      stack,
      related,
    };
  }

  const sides = [resolved.a, resolved.b].sort((x, y) => (x.slug < y.slug ? -1 : 1));
  const [first, second] = [sides[0]!.slug, sides[1]!.slug];
  const [ida, idb] = [sides[0]!.id, sides[1]!.id];
  const [[a, b], split, stack, shared, sharedApps, related] = await Promise.all([
    themeDetails(ctx, sides, opts),
    industrySplit(ctx, 'theme', ida, idb),
    sharedStack(ctx, 'theme', ida, idb),
    // Stores that ran both themes at some point (detection history).
    ctx.db.all<{ store_id: number }>(
      `SELECT DISTINCT x.store_id FROM store_themes x
       JOIN store_themes y ON y.store_id = x.store_id
       JOIN stores s ON s.id = x.store_id AND s.status = 'active'
       WHERE x.theme_id = (SELECT id FROM themes WHERE slug = ?) AND y.theme_id = (SELECT id FROM themes WHERE slug = ?)`,
      [first, second],
    ),
    ctx.db.all<Parameters<typeof appRef>[0] & { a_stores: number; b_stores: number }>(
      `SELECT ua.store_count AS a_stores, ub.store_count AS b_stores, ${APP_REF_COLS}
       FROM theme_app_usage ua
       JOIN theme_app_usage ub ON ub.app_id = ua.app_id
       JOIN apps a ON a.id = ua.app_id AND a.status = 'active'
       LEFT JOIN app_categories ac ON ac.id = a.category_id
       WHERE ua.theme_id = (SELECT id FROM themes WHERE slug = ?) AND ub.theme_id = (SELECT id FROM themes WHERE slug = ?)
       ORDER BY MIN(ua.store_count, ub.store_count) DESC, a.slug LIMIT 10`,
      [first, second],
    ),
    relatedLinks(ctx, 'theme', [first, second], canonical),
  ]);
  if (!a || !b) throw notFound(`Comparison '${pair}'`);
  return {
    ...base,
    title: comparisonTitle(a.theme.name, b.theme.name),
    apps: null,
    themes: { a, b },
    shared_stores: {
      total: shared.length,
      items: await storeRefsByIds(
        ctx,
        shared.slice(0, 12).map((s) => s.store_id),
      ),
    },
    shared_apps: sharedApps.map((r) => ({
      app: appRef(r),
      a_stores: r.a_stores,
      b_stores: r.b_stores,
    })),
    matrix: themeMatrix(ctx, a, b),
    price_models: null,
    topics: null,
    ...split,
    stack,
    related,
  };
}

async function relatedLinks(ctx: Ctx, kind: 'app' | 'theme', slugs: string[], exclude: string) {
  const links = await comparisonLinks(ctx, { kind, limit: 500 });
  return links
    .filter((l) => l.slug !== exclude && slugs.some((s) => l.a.slug === s || l.b.slug === s))
    .slice(0, 8);
}

// ---------------------------------------------------------------------------------------------
// Alternatives
// ---------------------------------------------------------------------------------------------
export async function getAlternatives(
  ctx: Ctx,
  slug: string,
  kind?: 'app' | 'theme',
): Promise<Alternatives> {
  const app = kind === 'theme' ? null : await findApp(ctx, slug);
  if (app) {
    const [[item], alts, links] = await Promise.all([
      hydrateApps(ctx, [app]),
      alternativeApps(ctx, app, 12),
      comparisonLinks(ctx, { kind: 'app', entityId: app.id, limit: 12 }),
    ]);
    const [shared, listings, curated] = await Promise.all([
      coInstallCounts(ctx, app.id, alts),
      listingFacts(ctx, [app.app_slug, ...alts.map((alt) => alt.slug)]),
      curatedPairs(
        ctx,
        'app',
        alts.map((alt) => canonicalPair(app.app_slug, alt.slug)),
      ),
    ]);
    const own = listings.get(app.app_slug);
    return {
      kind: 'app',
      slug: app.app_slug,
      title: `${app.app_short_name ?? app.app_name} alternatives`,
      app: item ?? null,
      theme: null,
      category: item?.category ?? null,
      items: alts.map((alt) => ({
        app: alt,
        theme: null,
        shared_stores: shared.get(alt.slug) ?? 0,
        compare_href: hrefs.compare(canonicalPair(app.app_slug, alt.slug)),
        compare_available: curated.has(canonicalPair(app.app_slug, alt.slug)),
        reasons: ['same-category'],
        price_model: listings.get(alt.slug)?.price_model ?? null,
        listed_under: listings.get(alt.slug)?.listed_under ?? null,
        only_here: onlyHere(listings.get(alt.slug), own),
      })),
      original: {
        price_model: own?.price_model ?? null,
        listed_under: own?.listed_under ?? null,
        launched_on: app.launched_on,
      },
      comparisons: links,
    };
  }
  const theme = kind === 'app' ? null : await findTheme(ctx, slug);
  if (!theme) throw notFound(`'${slug}'`);
  const [[item], similar, links] = await Promise.all([
    hydrateThemes(ctx, [theme]),
    similarThemes(ctx, theme, 12),
    comparisonLinks(ctx, { kind: 'theme', entityId: theme.id, limit: 12 }),
  ]);
  const [curated, features] = await Promise.all([
    curatedPairs(
      ctx,
      'theme',
      similar.map((x) => canonicalPair(theme.slug, x.theme.slug)),
    ),
    themeFeatures(ctx, [theme.slug, ...similar.map((x) => x.theme.slug)]),
  ]);
  const ownFeatures = features.get(theme.slug);
  return {
    kind: 'theme',
    slug: theme.slug,
    title: `${theme.name} alternatives`,
    app: null,
    theme: item ?? null,
    category: null,
    items: similar.map((s) => ({
      app: null,
      theme: s.theme,
      shared_stores: 0,
      compare_href: hrefs.compare(canonicalPair(theme.slug, s.theme.slug)),
      compare_available: curated.has(canonicalPair(theme.slug, s.theme.slug)),
      reasons: s.reasons,
      price_model: null,
      listed_under: null,
      only_here: ownFeatures
        ? (features.get(s.theme.slug) ?? []).filter((f) => !ownFeatures.includes(f))
        : [],
    })),
    original: { price_model: null, listed_under: null, launched_on: null },
    comparisons: links,
  };
}

interface ListingFacts {
  price_model: PriceModel;
  listed_under: string | null;
  lines: string[];
  readable: boolean;
}

/** Price model, App Store category and feature wording of several listings, in one query. */
async function listingFacts(ctx: Ctx, slugs: readonly string[]): Promise<Map<string, ListingFacts>> {
  const rows = await ctx.db.all<{
    slug: string;
    tagline: string | null;
    free_plan: number | null;
    from_price_cents: number | null;
    plans_json: string | null;
    features_json: string | null;
    app_store_category: string | null;
  }>(
    `SELECT slug, tagline, free_plan, from_price_cents, plans_json, features_json, app_store_category
     FROM apps WHERE slug IN (SELECT value FROM json_each(?))`,
    [jsonIds(slugs)],
  );
  return new Map(
    rows.map((r) => {
      const plans = parsePlans(r.plans_json);
      const features = parseStringArray(r.features_json);
      return [
        r.slug,
        {
          price_model: priceModel({
            free_plan: r.free_plan === null ? null : r.free_plan === 1,
            from_cents: r.from_price_cents,
            plans,
          }),
          listed_under: r.app_store_category,
          ...listingOf({ tagline: r.tagline, features, plans }),
        },
      ];
    }),
  );
}

const onlyHere = (alt: ListingFacts | undefined, own: ListingFacts | undefined) =>
  alt && own ? (topicGap(alt, own)?.a ?? []) : [];

/** Published Theme Store features of several themes, in page order. */
async function themeFeatures(ctx: Ctx, slugs: readonly string[]): Promise<Map<string, string[]>> {
  const rows = await ctx.db.all<{ slug: string; item: string }>(
    `SELECT t.slug, f.item FROM theme_features f JOIN themes t ON t.id = f.theme_id
     WHERE t.slug IN (SELECT value FROM json_each(?)) ORDER BY t.id, f.position`,
    [jsonIds(slugs)],
  );
  const out = new Map<string, string[]>();
  for (const r of rows) {
    const items = out.get(r.slug) ?? [];
    if (!items.includes(r.item)) items.push(r.item);
    out.set(r.slug, items);
  }
  return out;
}

async function coInstallCounts(ctx: Ctx, appId: number, alts: AppListItem[]) {
  const rows = await ctx.db.all<{ slug: string; n: number }>(
    `SELECT a.slug, c.store_count AS n FROM app_co_installs c JOIN apps a ON a.id = c.other_app_id
     WHERE c.app_id = ? AND a.slug IN (SELECT value FROM json_each(?))`,
    [appId, jsonIds(alts.map((a) => a.slug))],
  );
  return new Map(rows.map((r) => [r.slug, r.n]));
}

export async function listAlternatives(ctx: Ctx): Promise<ListAlternativesOutput> {
  const [apps, themes] = await Promise.all([
    ctx.db.all<Parameters<typeof appRef>[0] & { stores: number; alternatives: number }>(
      `SELECT COALESCE(st.store_count, 0) AS stores,
         (SELECT COUNT(*) FROM apps o WHERE o.category_id = a.category_id AND o.id <> a.id AND o.status = 'active') AS alternatives,
         ${APP_REF_COLS}
       FROM apps a
       LEFT JOIN app_categories ac ON ac.id = a.category_id
       LEFT JOIN app_stats st ON st.app_id = a.id
       WHERE a.status = 'active' AND COALESCE(st.store_count, 0) > 0
       ORDER BY stores DESC, a.slug`,
    ),
    ctx.db.all<{ slug: string; name: string; stores: number; alternatives: number }>(
      `SELECT t.slug, t.name, COALESCE(ts.store_count, 0) AS stores,
         (SELECT COUNT(*) FROM themes o WHERE o.id <> t.id AND o.status = 'active'
            AND (o.vendor_slug = t.vendor_slug OR o.price_cents = t.price_cents
                 OR (o.price_cents > 0 AND t.price_cents > 0
                     AND abs(o.price_cents - t.price_cents) <= 0.2 * max(o.price_cents, t.price_cents)))) AS alternatives
       FROM themes t LEFT JOIN theme_stats ts ON ts.theme_id = t.id
       WHERE t.status = 'active' ORDER BY stores DESC, t.slug`,
    ),
  ]);
  return {
    apps: apps
      .filter((a) => a.alternatives > 0)
      .map((a) => ({
        app: appRef(a),
        href: hrefs.alternatives(a.app_slug),
        alternatives: a.alternatives,
        stores: a.stores,
      })),
    themes: themes
      .filter((t) => t.alternatives > 0)
      .map((t) => ({
        theme: { slug: t.slug, name: t.name, href: hrefs.theme(t.slug) },
        href: hrefs.alternatives(t.slug),
        alternatives: t.alternatives,
        stores: t.stores,
      })),
  };
}
