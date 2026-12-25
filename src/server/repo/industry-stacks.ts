/**
 * One row per store industry: kinds of themes and the share of stores with an app for each job,
 * all measured over the hand-picked stores. `getInsights` answers for one industry in depth;
 * this puts every industry side by side in four statements.
 */
import type { Ctx } from '../api/v1/context.ts';
import type { IndustryStack, IndustryStacks } from '../api/v1/schemas/evidence.ts';
import { hrefs } from '../api/v1/hrefs.ts';
import { APP_REF_COLS, appRef, groupBy, price, ratio, themeRef, type AppRefRow } from './refs.ts';
import { median } from './page-anatomy.ts';

const CURATED = `s.status = 'active' AND s.is_curated = 1`;

interface StoreRow {
  category: string | null;
  category_name: string | null;
  app_count: number;
  last_seen: string;
  theme_id: number | null;
  is_custom: number;
  theme_name: string | null;
  same_name: number | null;
}
interface ThemeRow {
  id: number;
  slug: string;
  name: string;
  vendor: string | null;
  price_cents: number | null;
  price_label: string | null;
}
interface JobRow {
  category: string | null;
  slug: string;
  name: string;
  n: number;
  several: number;
}
interface AppRow extends AppRefRow {
  category: string | null;
  job: string;
  n: number;
}

export async function listIndustryStacks(ctx: Ctx): Promise<IndustryStacks> {
  const [stores, themes, jobs, apps] = await Promise.all([
    ctx.db.all<StoreRow>(
      `SELECT s.category_slug AS category, c.name AS category_name, s.app_count, s.last_seen,
         s.current_theme_id AS theme_id, s.current_theme_is_custom AS is_custom,
         s.current_theme_name AS theme_name, k.n AS same_name
       FROM stores s
       LEFT JOIN store_categories c ON c.slug = s.category_slug
       LEFT JOIN (SELECT lower(current_theme_name) AS name, COUNT(*) AS n FROM stores
                  WHERE status = 'active' AND current_theme_name IS NOT NULL GROUP BY 1) k
         ON k.name = lower(s.current_theme_name)
       WHERE ${CURATED}`,
    ),
    ctx.db.all<ThemeRow>(
      `SELECT id, slug, name, vendor, price_cents, price_label FROM themes WHERE status = 'active'`,
    ),
    ctx.db.all<JobRow>(
      `SELECT category, slug, name, COUNT(*) AS n, SUM(apps > 1) AS several FROM (
         SELECT s.category_slug AS category, ac.slug, ac.name, COUNT(*) AS apps
         FROM store_apps sa
         JOIN stores s ON s.id = sa.store_id AND ${CURATED}
         JOIN apps a ON a.id = sa.app_id AND a.status = 'active'
         JOIN app_categories ac ON ac.id = a.category_id
         WHERE sa.removed_at IS NULL
         GROUP BY s.id, ac.id)
       GROUP BY category, slug`,
    ),
    ctx.db.all<AppRow>(
      `SELECT ${APP_REF_COLS}, s.category_slug AS category, ac.slug AS job, COUNT(*) AS n
       FROM store_apps sa
       JOIN stores s ON s.id = sa.store_id AND ${CURATED}
       JOIN apps a ON a.id = sa.app_id AND a.status = 'active'
       JOIN app_categories ac ON ac.id = a.category_id
       WHERE sa.removed_at IS NULL
       GROUP BY s.category_slug, a.id`,
    ),
  ]);
  const themeById = new Map(themes.map((t) => [t.id, t]));

  // Jobs in one shared order: most common across all stores first.
  const totals = new Map<string, { slug: string; name: string; n: number }>();
  for (const j of jobs) {
    const t = totals.get(j.slug) ?? { slug: j.slug, name: j.name, n: 0 };
    totals.set(j.slug, { ...t, n: t.n + j.n });
  }
  const jobOrder = [...totals.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));

  const stack = (
    industry: IndustryStack['industry'],
    rows: StoreRow[],
    inScope: (category: string | null) => boolean,
  ): IndustryStack => {
    const kinds = { free: 0, paid: 0, other_named: 0, one_off: 0, undetected: 0 };
    const appsOn: Record<'free' | 'paid', number[]> = { free: [], paid: [] };
    const perTheme = new Map<number, number>();
    for (const r of rows) {
      const theme = r.theme_id !== null && !r.is_custom ? themeById.get(r.theme_id) : undefined;
      if (theme) {
        perTheme.set(theme.id, (perTheme.get(theme.id) ?? 0) + 1);
        const kind = theme.price_cents === 0 ? 'free' : 'paid';
        kinds[kind] += 1;
        appsOn[kind].push(r.app_count);
      } else if (r.is_custom || r.same_name === 1) kinds.one_off += 1;
      else if (r.theme_name) kinds.other_named += 1;
      else kinds.undetected += 1;
    }
    const counts = new Map<string, { n: number; several: number }>();
    for (const j of jobs) {
      if (!inScope(j.category)) continue;
      const c = counts.get(j.slug) ?? { n: 0, several: 0 };
      counts.set(j.slug, { n: c.n + j.n, several: c.several + j.several });
    }
    const perApp = new Map<string, AppRow>();
    for (const a of apps) {
      if (!inScope(a.category)) continue;
      const sum = perApp.get(a.app_slug);
      perApp.set(a.app_slug, sum ? { ...sum, n: sum.n + a.n } : a);
    }
    const appsByJob = groupBy([...perApp.values()], (a) => a.job);
    return {
      industry,
      stores: rows.length,
      apps_median: median(rows.map((r) => r.app_count)),
      themes: {
        ...kinds,
        free_apps_median: median(appsOn.free),
        paid_apps_median: median(appsOn.paid),
        top: [...perTheme]
          .sort((a, b) => b[1] - a[1] || a[0] - b[0])
          .slice(0, 3)
          .map(([id, n]) => {
            const t = themeById.get(id)!;
            return { theme: themeRef(t), price: price(t.price_cents, t.price_label), stores: n };
          }),
      },
      jobs: jobOrder.map((j) => ({
        category: { slug: j.slug, name: j.name, href: hrefs.appCategory(j.slug) },
        stores: counts.get(j.slug)?.n ?? 0,
        share: ratio(counts.get(j.slug)?.n ?? 0, rows.length),
        several: counts.get(j.slug)?.several ?? 0,
        apps: (appsByJob.get(j.slug) ?? [])
          .sort((a, b) => b.n - a.n || a.app_slug.localeCompare(b.app_slug))
          .slice(0, 2)
          .map((a) => ({ app: appRef(a), stores: a.n })),
      })),
    };
  };

  const seen = stores.map((s) => s.last_seen.slice(0, 10)).sort();
  const appCounts = new Map<number, number>();
  for (const s of stores) appCounts.set(s.app_count, (appCounts.get(s.app_count) ?? 0) + 1);

  return {
    sample: {
      stores: stores.length,
      scanned_from: seen[0] ?? ctx.data.dataAsOf,
      scanned_to: seen[seen.length - 1] ?? ctx.data.dataAsOf,
      source: ctx.data.scanSourceId,
    },
    app_counts: [...appCounts]
      .sort((a, b) => a[0] - b[0])
      .map(([n, count]) => ({ apps: n, stores: count })),
    overall: stack(null, stores, () => true),
    industries: [...groupBy(stores, (s) => s.category)]
      .flatMap(([slug, rows]) =>
        slug
          ? [
              stack(
                {
                  slug,
                  name: rows[0]!.category_name ?? slug,
                  href: hrefs.storeCategory(slug),
                },
                rows,
                (category) => category === slug,
              ),
            ]
          : [],
      )
      .sort((a, b) => b.stores - a.stores || a.industry!.name.localeCompare(b.industry!.name)),
  };
}
