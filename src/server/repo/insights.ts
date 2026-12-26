/**
 * What the hand-picked (curated) stores run: themes and apps per job, overall or for one
 * industry, always next to the overall share so a page can say what is unusual.
 *
 * Shares use one population: active curated stores. They are the only ones with an industry, and
 * mixing in the wider scan would compare different kinds of stores. Four statements per call.
 */
import type { Ctx } from '../api/v1/context.ts';
import { notFound } from '../api/v1/errors.ts';
import { hrefs } from '../api/v1/hrefs.ts';
import type { Industry, InsightJob, Insights } from '../api/v1/schemas/insights.ts';
import {
  APP_REF_COLS,
  appRef,
  boolOrNull,
  groupBy,
  price,
  ratio,
  themeRef,
  type AppRefRow,
} from './refs.ts';
import { planSteps } from './plan-steps.ts';

const CURATED = `s.status = 'active' AND s.is_curated = 1`;

interface StoreRow {
  category: string | null;
  category_name: string | null;
  theme_id: number | null;
  app_count: number;
  last_seen: string;
}
interface ThemeRow {
  id: number;
  slug: string;
  name: string;
  vendor: string | null;
  price_cents: number | null;
  price_label: string | null;
}
interface AppRow extends AppRefRow {
  category_id: number;
  rating: number | null;
  from_price_cents: number | null;
  free_plan: number | null;
  plans_json?: string | null;
  n: number;
  overall: number;
}
interface JobRow {
  id: number;
  slug: string;
  name: string;
  n: number;
  overall: number;
}

export const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
};

const tally = <K>(keys: Iterable<K>): Map<K, number> => {
  const out = new Map<K, number>();
  for (const k of keys) out.set(k, (out.get(k) ?? 0) + 1);
  return out;
};

export async function getInsights(
  ctx: Ctx,
  input: { category?: string; per_job: number; plans?: boolean },
): Promise<Insights> {
  const category = input.category ?? null;
  const [stores, themes, apps, jobs] = await Promise.all([
    ctx.db.all<StoreRow>(
      `SELECT s.category_slug AS category, c.name AS category_name, s.app_count, s.last_seen,
         CASE WHEN s.current_theme_is_custom = 0 THEN s.current_theme_id END AS theme_id
       FROM stores s LEFT JOIN store_categories c ON c.slug = s.category_slug
       WHERE ${CURATED}`,
    ),
    ctx.db.all<ThemeRow>(
      `SELECT id, slug, name, vendor, price_cents, price_label FROM themes WHERE status = 'active'`,
    ),
    ctx.db.all<AppRow>(
      `SELECT ${APP_REF_COLS}, a.category_id, a.rating, a.from_price_cents, a.free_plan,
         ${input.plans ? 'a.plans_json,' : ''}
         SUM(CASE WHEN ?1 IS NULL OR s.category_slug = ?1 THEN 1 ELSE 0 END) AS n,
         COUNT(*) AS overall
       FROM store_apps sa
       JOIN stores s ON s.id = sa.store_id AND ${CURATED}
       JOIN apps a ON a.id = sa.app_id AND a.status = 'active'
       JOIN app_categories ac ON ac.id = a.category_id
       WHERE sa.removed_at IS NULL
       GROUP BY a.id
       HAVING n > 0
       ORDER BY n DESC, overall DESC, a.short_name`,
      [category],
    ),
    ctx.db.all<JobRow>(
      `SELECT ac.id, ac.slug, ac.name,
         COUNT(DISTINCT CASE WHEN ?1 IS NULL OR s.category_slug = ?1 THEN s.id END) AS n,
         COUNT(DISTINCT s.id) AS overall
       FROM store_apps sa
       JOIN stores s ON s.id = sa.store_id AND ${CURATED}
       JOIN apps a ON a.id = sa.app_id AND a.status = 'active'
       JOIN app_categories ac ON ac.id = a.category_id
       WHERE sa.removed_at IS NULL
       GROUP BY ac.id
       HAVING n > 0
       ORDER BY n DESC, ac.name`,
      [category],
    ),
  ]);

  const themeById = new Map(themes.map((t) => [t.id, t]));
  const topTheme = (rows: StoreRow[]) => {
    const counts = [...tally(rows.flatMap((r) => (r.theme_id === null ? [] : [r.theme_id])))];
    counts.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    const t = counts[0] ? themeById.get(counts[0][0]) : undefined;
    return t ? themeRef(t) : null;
  };
  const industries: Industry[] = [...groupBy(stores, (s) => s.category)]
    .flatMap(([slug, rows]) =>
      slug
        ? [
            {
              slug,
              name: rows[0]!.category_name ?? slug,
              href: hrefs.storeCategory(slug),
              stores: rows.length,
              top_theme: topTheme(rows),
            },
          ]
        : [],
    )
    .sort((a, b) => b.stores - a.stores || a.name.localeCompare(b.name));

  const industry = category ? (industries.find((i) => i.slug === category) ?? null) : null;
  if (category && !industry) throw notFound(`Industry '${category}'`);

  const seen = stores.map((s) => s.last_seen.slice(0, 10)).sort();
  const sample = category ? stores.filter((s) => s.category === category) : stores;
  const inSample = tally(sample.map((s) => s.theme_id));
  const inAll = tally(stores.map((s) => s.theme_id));
  const themeItems = themes
    .map((t) => ({
      theme: themeRef(t),
      price: price(t.price_cents, t.price_label),
      stores: inSample.get(t.id) ?? 0,
      share: ratio(inSample.get(t.id) ?? 0, sample.length),
      overall_share: ratio(inAll.get(t.id) ?? 0, stores.length),
    }))
    .filter((t) => t.stores > 0)
    .sort((a, b) => b.stores - a.stores || a.theme.name.localeCompare(b.theme.name));
  const count = (free: boolean) =>
    themeItems.filter((t) => t.price.is_free === free).reduce((n, t) => n + t.stores, 0);

  const appsByJob = groupBy(apps, (a) => a.category_id);
  const jobItems: InsightJob[] = jobs.map((j) => ({
    category: { slug: j.slug, name: j.name, href: hrefs.appCategory(j.slug) },
    stores: j.n,
    share: ratio(j.n, sample.length),
    overall_share: ratio(j.overall, stores.length),
    apps: (appsByJob.get(j.id) ?? []).slice(0, input.per_job).map((a) => ({
      app: appRef(a),
      stores: a.n,
      share: ratio(a.n, sample.length),
      overall_share: ratio(a.overall, stores.length),
      rating: a.rating,
      from_cents: a.from_price_cents,
      free_plan: boolOrNull(a.free_plan),
      ...(input.plans && { plans: planSteps(a.plans_json ?? null, a.from_price_cents) }),
    })),
  }));

  return {
    industry,
    sample: {
      stores: sample.length,
      as_of: ctx.data.dataAsOf,
      scanned_from: seen[0] ?? ctx.data.dataAsOf,
      scanned_to: seen[seen.length - 1] ?? ctx.data.dataAsOf,
      source: ctx.data.scanSourceId,
    },
    apps_per_store: {
      median: median(sample.map((s) => s.app_count)),
      overall_median: median(stores.map((s) => s.app_count)),
    },
    themes: {
      identified: themeItems.reduce((n, t) => n + t.stores, 0),
      free: count(true),
      paid: count(false),
      items: themeItems,
    },
    jobs: jobItems,
    industries,
  };
}
