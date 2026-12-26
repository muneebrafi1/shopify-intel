/**
 * The tables people can download on /data: counts per theme, app, job, industry and section type.
 * Aggregates only. A row never names a store, and every row says how many stores (or pages) it was
 * counted on, so a number stays true when it is copied out of its table.
 */
import { formatCount } from '~/lib/format';
import { dateRange } from '~/components/guides/text';
import type { ApiClient } from '~/server/api/v1/client';
import { APP_USE, ORDER_DEVICES, ORDER_PAGES, THEME_USE, sectionOrder } from './inputs';

/** In the order of the page: what people ask for most, first. */
export const TABLE_SLUGS = [
  'theme-use',
  'app-use-by-job',
  'stores-by-industry',
  'theme-use-by-industry',
  'app-jobs-by-industry',
  'section-order',
] as const;
export type TableSlug = (typeof TABLE_SLUGS)[number];
export const isTableSlug = (slug: string): slug is TableSlug =>
  (TABLE_SLUGS as readonly string[]).includes(slug);

export type Cell = string | number | null;
export interface Column {
  key: string;
  /** Heading on the page. */
  label: string;
  /** What the column holds, for people and for structured data. */
  about: string;
  num?: boolean;
  /** Shown in the preview on the page. */
  shown?: boolean;
  /** Left out of the preview on a phone, where the rest has to fit. */
  extra?: boolean;
}
type Row = Record<string, Cell>;
export interface Table {
  slug: TableSlug;
  title: string;
  /** What you can answer with it. */
  about: string;
  /** What one row is counted on: "980 stores, read 17 Nov to 1 Dec 2026". */
  counted: string;
  /** Days the stores or pages were read, YYYY-MM-DD. */
  from: string;
  to: string;
  columns: readonly Column[];
  /** The column whose name the `page` column is the address of. */
  subject: string;
  /** Something to know before using it that does not hold for the other tables. */
  note?: string;
  rows: Row[];
}

/** 0.0796 → 8, 0.034 → 3.4: percent with one decimal, a number a spreadsheet can use. */
const percent = (share: number): number => Math.round(share * 1000) / 10;
const col = (key: string, label: string, about: string, shown = true, num = false): Column => ({
  key,
  label,
  about,
  shown,
  num,
});
const extra = (column: Column): Column => ({ ...column, extra: true });
const num = (key: string, label: string, about: string, shown = true): Column =>
  col(key, label, about, shown, true);

const CHECKED = num('stores_checked', 'Of', 'Stores the count is measured against', false);
const SHARE = num('share_percent', 'Share, %', 'stores divided by stores_checked, in percent');
const page = (what: string) => col('page', 'Page', `Page about the ${what}, to link to`, false);

interface Dates {
  from: string;
  to: string;
}
const day = (value: string) => value.slice(0, 10);
const storesCounted = (n: number, d: Dates) =>
  `${formatCount(n)} stores, read ${dateRange(d.from, d.to)}`;

async function themeUse(api: ApiClient, abs: (path: string) => string): Promise<Table> {
  const [{ data }, { data: stacks }] = await Promise.all([
    api.listThemes(THEME_USE),
    api.listIndustryStacks({}),
  ]);
  const dates = { from: day(stacks.sample.scanned_from), to: day(stacks.sample.scanned_to) };
  return {
    slug: 'theme-use',
    title: 'Theme use',
    about: 'How many stores run each theme we follow, with its maker and price.',
    counted: storesCounted(stacks.sample.stores, dates),
    ...dates,
    subject: 'theme',
    columns: [
      num('rank', 'Rank', 'Place by number of stores; equal counts share a place'),
      col('theme', 'Theme', 'Name of the theme'),
      extra(col('maker', 'Made by', 'Who makes the theme')),
      num(
        'price_usd',
        'Price, $',
        'Theme Store price in US dollars, 0 for a free theme, empty when not listed',
      ),
      num('stores', 'Stores', 'Stores we found the theme on'),
      CHECKED,
      SHARE,
      page('theme'),
    ],
    rows: data.items.map((t) => ({
      rank: t.usage.rank,
      theme: t.name,
      maker: t.vendor,
      price_usd: t.price.cents === null ? null : t.price.cents / 100,
      stores: t.usage.stores,
      stores_checked: t.usage.denominator,
      share_percent: percent(t.usage.share),
      page: abs(t.href),
    })),
  };
}

async function typicalStores(api: ApiClient, abs: (path: string) => string): Promise<Table> {
  const { data } = await api.listIndustryStacks({});
  const dates = { from: day(data.sample.scanned_from), to: day(data.sample.scanned_to) };
  return {
    slug: 'stores-by-industry',
    title: 'A typical store, by industry',
    about: 'Apps on the middle store and the kind of theme stores run, for each industry.',
    counted: storesCounted(data.sample.stores, dates),
    ...dates,
    subject: 'industry',
    columns: [
      col('industry', 'Industry', 'What the stores mainly sell; the first row is all stores'),
      num('stores_checked', 'Stores', 'Stores we checked in the industry'),
      num('apps_median', 'Apps', 'Apps we could detect on the middle store (median)'),
      num('free_theme', 'Free theme', 'Stores on a free theme we follow'),
      extra(num('paid_theme', 'Paid theme', 'Stores on a paid theme we follow')),
      num(
        'other_shared_theme',
        'Other shared theme',
        'Stores on another theme name that several stores share',
        false,
      ),
      extra(
        num(
          'own_or_custom_theme',
          'Own or custom',
          'Stores on a custom theme, or one no other store has',
        ),
      ),
      num('theme_not_found', 'Not found', 'Stores where we could not tell', false),
      col('top_theme', 'Most used theme', 'Most used theme among the ones we follow', false),
      num('top_theme_stores', 'Stores on it', 'Stores on that theme', false),
      page('industry'),
    ],
    rows: [data.overall, ...data.industries].map((i) => ({
      industry: i.industry?.name ?? 'All stores',
      stores_checked: i.stores,
      apps_median: i.apps_median,
      free_theme: i.themes.free,
      paid_theme: i.themes.paid,
      other_shared_theme: i.themes.other_named,
      own_or_custom_theme: i.themes.one_off,
      theme_not_found: i.themes.undetected,
      top_theme: i.themes.top[0]?.theme.name ?? null,
      top_theme_stores: i.themes.top[0]?.stores ?? null,
      page: abs(i.industry?.href ?? '/stores'),
    })),
  };
}

async function themesByIndustry(api: ApiClient, abs: (path: string) => string): Promise<Table> {
  const [{ data }, { data: stacks }] = await Promise.all([
    api.listThemes(THEME_USE),
    api.listIndustryStacks({}),
  ]);
  const dates = { from: day(stacks.sample.scanned_from), to: day(stacks.sample.scanned_to) };
  const place = new Map(stacks.industries.map((i, n) => [i.industry?.slug, n]));
  return {
    slug: 'theme-use-by-industry',
    title: 'Theme use by industry',
    about: 'Which themes the stores in one line of business run, next to the overall share.',
    counted: storesCounted(stacks.sample.stores, dates),
    ...dates,
    subject: 'theme',
    columns: [
      col('industry', 'Industry', 'What the stores mainly sell'),
      col('theme', 'Theme', 'Name of the theme'),
      num('stores', 'Stores', 'Stores in the industry on the theme'),
      extra(num('stores_checked', 'Of', 'Stores we checked in the industry')),
      SHARE,
      extra(
        num(
          'share_all_stores_percent',
          'All stores, %',
          'Share of all the stores we checked on the theme',
        ),
      ),
      page('theme'),
    ],
    rows: data.items
      .flatMap((t) => t.industries.map((i) => ({ t, i })))
      .sort(
        (a, b) =>
          (place.get(a.i.slug) ?? 99) - (place.get(b.i.slug) ?? 99) ||
          b.i.stores - a.i.stores ||
          a.t.name.localeCompare(b.t.name),
      )
      .map(({ t, i }) => ({
        industry: i.name,
        theme: t.name,
        stores: i.stores,
        stores_checked: i.of,
        share_percent: percent(i.share),
        share_all_stores_percent: percent(i.overall_share),
        page: abs(t.href),
      })),
  };
}

async function appUse(api: ApiClient, abs: (path: string) => string): Promise<Table> {
  const { data } = await api.getInsights(APP_USE);
  const dates = { from: day(data.sample.scanned_from), to: day(data.sample.scanned_to) };
  return {
    slug: 'app-use-by-job',
    title: 'App use by job',
    about: `The ${APP_USE.per_job} most used apps for each job, such as email, reviews and returns.`,
    counted: storesCounted(data.sample.stores, dates),
    ...dates,
    subject: 'app',
    columns: [
      col('job', 'Job', 'What the app is for'),
      col('app', 'App', 'Name of the app'),
      num('stores', 'Stores', 'Stores we found the app on'),
      CHECKED,
      SHARE,
      num(
        'stores_with_job',
        'Stores with an app for the job',
        'Stores with any app for the job',
        false,
      ),
      page('app'),
    ],
    rows: data.jobs.flatMap((j) =>
      j.apps.map((a) => ({
        job: j.category.name,
        app: a.app.short_name,
        stores: a.stores,
        stores_checked: data.sample.stores,
        share_percent: percent(a.share),
        stores_with_job: j.stores,
        page: abs(a.app.href),
      })),
    ),
  };
}

async function jobsByIndustry(api: ApiClient, abs: (path: string) => string): Promise<Table> {
  const { data } = await api.listIndustryStacks({});
  const dates = { from: day(data.sample.scanned_from), to: day(data.sample.scanned_to) };
  return {
    slug: 'app-jobs-by-industry',
    title: 'What each industry uses apps for',
    about:
      'For each industry and job: the share of stores with an app for it, and the two they use most.',
    counted: storesCounted(data.sample.stores, dates),
    ...dates,
    subject: 'industry',
    columns: [
      col('industry', 'Industry', 'What the stores mainly sell; the first rows are all stores'),
      col('job', 'Job', 'What the apps are for'),
      num('stores', 'Stores', 'Stores with at least one app for the job'),
      extra(num('stores_checked', 'Of', 'Stores we checked in the industry')),
      SHARE,
      num(
        'stores_with_several',
        'With two or more',
        'Stores with two or more apps for the job',
        false,
      ),
      extra(col('top_app', 'Most used app', 'Most used app for the job in the industry')),
      num('top_app_stores', 'Stores on it', 'Stores on that app', false),
      col('second_app', 'Second', 'Second most used app', false),
      num('second_app_stores', 'Stores on it', 'Stores on that app', false),
      page('industry'),
    ],
    rows: [data.overall, ...data.industries].flatMap((i) =>
      i.jobs.map((j) => ({
        industry: i.industry?.name ?? 'All stores',
        job: j.category.name,
        stores: j.stores,
        stores_checked: i.stores,
        share_percent: percent(j.share),
        stores_with_several: j.several,
        top_app: j.apps[0]?.app.short_name ?? null,
        top_app_stores: j.apps[0]?.stores ?? null,
        second_app: j.apps[1]?.app.short_name ?? null,
        second_app_stores: j.apps[1]?.stores ?? null,
        page: abs(i.industry?.href ?? j.category.href),
      })),
    ),
  };
}

const SCREEN = { desktop: 'desktop', mobile: 'phone' } as const;

async function sectionPlaces(api: ApiClient, abs: (path: string) => string): Promise<Table | null> {
  const views = await Promise.all(
    ORDER_PAGES.flatMap((p) => ORDER_DEVICES.map((d) => api.getPageAnatomy(sectionOrder(p, d)))),
  );
  const seen = views.map((v) => v.data).filter((v) => v.sample.pages > 0);
  const days = seen
    .flatMap((v) => [v.sample.captured_from, v.sample.captured_to])
    .flatMap((d) => (d ? [day(d)] : []))
    .sort();
  if (seen.length === 0 || days.length === 0) return null;
  const pages = seen.reduce((n, v) => n + v.sample.pages, 0);
  const [from, to] = [days[0]!, days[days.length - 1]!];
  return {
    slug: 'section-order',
    title: 'What comes where on a page',
    about:
      'How many home, collection and product pages have each section, and where it usually sits.',
    counted: `${formatCount(pages)} pages, captured ${dateRange(from, to)}`,
    from,
    to,
    subject: 'section',
    ...(seen.some((v) => !v.sample.whole_page)
      ? {
          note: 'Some pages were captured down to a few screens only, so sections far down are undercounted.',
        }
      : {}),
    columns: [
      col('page_type', 'Page', 'home, collection or product'),
      extra(col('screen', 'Screen', 'desktop (1440 px wide) or phone (390 px wide)')),
      num('place', 'Place', 'Place of the section in the usual order, counted from the top'),
      col('section', 'Section', 'Name of the section'),
      extra(num('pages', 'Pages', 'Pages with at least one of these sections')),
      num('pages_captured', 'Of', 'Pages of this type and screen we captured', false),
      num('share_percent', 'Share, %', 'pages divided by pages_captured, in percent'),
      num(
        'px_from_top',
        'Starts at, px',
        'Usual distance from the top of the page in pixels (median)',
        false,
      ),
      num(
        'used_twice_percent',
        'Used twice, %',
        'Of the pages that have it, the share that uses it more than once',
        false,
      ),
      page('section'),
    ],
    rows: seen.flatMap((v) =>
      v.sections.map((s, i) => ({
        page_type: v.page_type,
        screen: SCREEN[v.device],
        place: i + 1,
        section: s.type.name,
        pages: s.pages,
        pages_captured: v.sample.pages,
        share_percent: percent(s.share),
        px_from_top: s.top_px,
        used_twice_percent: percent(s.repeated),
        page: abs(s.type.href),
      })),
    ),
  };
}

type Builder = (api: ApiClient, abs: (path: string) => string) => Promise<Table | null>;
const BUILDERS: Record<TableSlug, Builder> = {
  'theme-use': themeUse,
  'app-use-by-job': appUse,
  'stores-by-industry': typicalStores,
  'theme-use-by-industry': themesByIndustry,
  'app-jobs-by-industry': jobsByIndustry,
  'section-order': sectionPlaces,
};

const absolute = (origin: string) => (path: string) => new URL(path, origin).href;
/** One table, or null when there is nothing to count yet (no captured pages). */
export const buildTable = (
  api: ApiClient,
  slug: TableSlug,
  origin: string,
): Promise<Table | null> => BUILDERS[slug](api, absolute(origin));

/** Every table that has rows. Answers shared between tables are asked for once. */
export async function buildTables(api: ApiClient, origin: string): Promise<Table[]> {
  const shared = once(api);
  const all = await Promise.all(TABLE_SLUGS.map((slug) => buildTable(shared, slug, origin)));
  return all.filter((t): t is Table => t !== null && t.rows.length > 0);
}

/** The same client, asking each question one time. For one response only: it never forgets. */
export function once(api: ApiClient): ApiClient {
  const asked = new Map<string, unknown>();
  return new Proxy(api, {
    get(target, name) {
      const call = Reflect.get(target, name) as (input?: unknown) => unknown;
      return (input?: unknown) => {
        const key = `${String(name)} ${JSON.stringify(input ?? {})}`;
        if (!asked.has(key)) asked.set(key, call(input));
        return asked.get(key);
      };
    },
  });
}
