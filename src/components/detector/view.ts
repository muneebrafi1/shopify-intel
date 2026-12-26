/**
 * The detector's answer as the page shows it, built from a check result and our own data (theme
 * prices, app facts, captures of other stores). Reads only; pages render what this returns.
 */
import { isBuildName } from '~/components/stores/query';
import { detectedName, jobWords, joinList } from '~/components/stores/words';
import { displayThemeName, formatDate, formatPrice, pluralize } from '~/lib/format';
import type { ApiClient } from '~/server/api/v1/client';
import type {
  AppListItem,
  ComparisonLink,
  ScreenshotThumb,
  StoreDetail,
  StoreListItem,
  ThemeDetail,
} from '~/server/api/v1/types';
import type { CheckResult, LiveOutcome } from '~/server/detect/check';
import {
  addressMessage,
  busyMessage,
  failureMessage,
  notShopifyMessage,
  optedOutMessage,
  type Problem,
} from '~/server/detect/messages';
import {
  cleanVersion,
  describeTheme,
  isNamedAfterStore,
  type ThemeReading,
} from '~/server/detect/theme';

export interface AnswerTag {
  label: string;
  value: string;
  href: string | null;
}
export interface AppJob {
  /** "Email and SMS"; `tag` is the short form for a swing tag: "Email". */
  name: string;
  tag: string;
  href: string | null;
  apps: AppListItem[];
}
/** Another store on the same theme, with its home page. */
export interface Sibling {
  domain: string;
  name: string;
  href: string;
  preview: ScreenshotThumb;
}
export interface AnswerFact {
  label: string;
  value: string;
  href?: string;
}
export interface DetectorAnswer {
  kind: 'answer';
  domain: string;
  /** The store's name when we know it, else its address. */
  name: string;
  visitUrl: string;
  source: 'catalog' | 'live';
  checkedAt: string;
  /** Our own page about the store. */
  storeHref: string | null;
  canRecheck: boolean;
  headline: string;
  summary: string[];
  tags: AnswerTag[];
  facts: AnswerFact[];
  theme: { name: string; href: string | null; slug: string | null } | null;
  jobs: AppJob[];
  /** Detected apps we have no page for. */
  otherApps: string[];
  appCount: number;
  appsState: 'read' | 'no-rules';
  preview: ScreenshotThumb | null;
  siblings: { items: Sibling[]; total: number; href: string | null };
  comparisons: ComparisonLink[];
  /** What the page itself printed (live checks). */
  printed: AnswerFact[];
  caveats: string[];
}
export interface DetectorProblem extends Problem {
  kind: 'problem';
  domain: string | null;
  /** Stores whose name matches what was typed. */
  matches: StoreListItem[];
  storeHref: string | null;
  /** 429 for used-up allowances, else 200: the page did what it could. */
  httpStatus: 200 | 429;
  retryAfter: number | null;
}
export type DetectorView = DetectorAnswer | DetectorProblem;

const SIBLINGS = 8;

/** Detected slug → our app page's slug, aliases included (src/server/detect/apps.ts). */
export type AppPages = (slugs: string[]) => Promise<Map<string, string>>;

export async function buildView(
  api: ApiClient,
  appPages: AppPages,
  result: CheckResult,
  typed: string,
): Promise<DetectorView> {
  switch (result.kind) {
    case 'invalid':
      return problem(addressMessage(result.problem, result.hint), {
        domain: result.hint,
        matches: ['no-ending', 'not-an-address'].includes(result.problem)
          ? await storesNamed(api, typed)
          : [],
      });
    case 'opted-out':
      return problem(optedOutMessage(result.domain), { domain: null });
    case 'busy':
      return {
        ...problem(busyMessage(result.retryAfter), { domain: result.domain }),
        httpStatus: 429,
        retryAfter: result.retryAfter,
      };
    case 'known': {
      const { data } = await api.getStore({ domain: result.domain });
      return knownAnswer(api, data);
    }
    case 'live':
      return liveView(api, appPages, result);
  }
}

const problem = (
  p: Problem,
  extra: { domain: string | null; matches?: StoreListItem[]; storeHref?: string | null },
): DetectorProblem => ({
  kind: 'problem',
  ...p,
  domain: extra.domain,
  matches: extra.matches ?? [],
  storeHref: extra.storeHref ?? null,
  httpStatus: 200,
  retryAfter: null,
});

/** Stores we know that match a typed name ("gymshark" → gymshark.com). */
async function storesNamed(api: ApiClient, typed: string): Promise<StoreListItem[]> {
  const q = typed
    .replace(/[^\p{L}\p{N}&' -]+/gu, ' ')
    .trim()
    .slice(0, 60);
  if (q.length < 2) return [];
  const res = await api
    .listStores({ q, scope: 'curated', sort: 'rank', limit: 3, facets: false })
    .catch(() => null);
  return res?.data.items ?? [];
}

// ---------------------------------------------------------------------------------------------
// A store in the catalog
// ---------------------------------------------------------------------------------------------
async function knownAnswer(api: ApiClient, detail: StoreDetail): Promise<DetectorAnswer> {
  const { store } = detail;
  const reading = catalogueReading(detail);
  const slugs = detail.apps.groups.flatMap((g) => g.apps.map((a) => a.slug));
  return assemble(api, {
    domain: store.domain,
    name: store.display_name,
    visitUrl: store.url,
    source: 'catalog',
    checkedAt: detail.detection.last_seen,
    storeHref: store.href,
    reading,
    noTheme:
      'It did not name one when we last looked. Stores that build their own pages on top of Shopify often do not.',
    slugs,
    otherSlugs: detail.apps.unresolved.slugs,
    appsState: 'read',
    preview: store.preview,
    printed: [],
    caveats: [],
  });
}

function catalogueReading(detail: StoreDetail): ThemeReading | null {
  const t = detail.store.theme;
  const base = {
    version: cleanVersion(t.version),
    theme_store_id: null,
    basis: null,
    renamed: false,
  };
  if (t.theme) return { kind: 'catalog', slug: t.theme.slug, name: t.theme.name, ...base };
  if (!t.name && !t.is_custom) return null;
  const name = displayThemeName({ rawName: t.name, isCustom: t.is_custom });
  if (name === 'Custom theme' || isBuildName(name))
    return { kind: 'custom', slug: null, name: null, ...base };
  if (isNamedAfterStore(name, detail.store.domain, detail.store.display_name))
    return { kind: 'own', slug: null, name: null, ...base };
  return { kind: 'named', slug: null, name, ...base };
}

// ---------------------------------------------------------------------------------------------
// A live check
// ---------------------------------------------------------------------------------------------
async function liveView(
  api: ApiClient,
  appPages: AppPages,
  result: Extract<CheckResult, { kind: 'live' }>,
): Promise<DetectorView> {
  const { outcome } = result;
  const storeHref = result.known ? `/stores/${result.known}` : null;
  if (outcome.status === 'failed')
    return problem(failureMessage(outcome.domain, outcome.reason, outcome.http_status), {
      domain: result.asked,
      storeHref,
    });
  const { reading } = outcome;
  if (reading.kind === 'other')
    return problem(notShopifyMessage(outcome.domain, reading.platform), {
      domain: result.asked,
      storeHref,
    });

  const found = reading.apps ?? [];
  const [themes, store, pages] = await Promise.all([
    api.listThemes({ sort: 'usage', limit: 48 }),
    result.known
      ? api
          .listStores({ domains: [result.known], scope: 'curated', limit: 1, facets: false })
          .catch(() => null)
      : null,
    appPages(found),
  ]);
  const theme =
    reading.kind === 'storefront' && reading.theme
      ? describeTheme(reading.theme, {
          domain: outcome.domain,
          known: themes.data.items,
          official: reading.official,
        })
      : null;
  const known = store?.data.items[0] ?? null;
  const caveats: string[] = [];
  if (result.asked !== outcome.domain)
    caveats.push(`${result.asked} sent us on to ${outcome.domain}, so that is the store we read.`);
  if (reading.kind === 'storefront' && reading.password)
    caveats.push(
      'The store is behind a password page. The theme is the real one, but most apps only load once the store is open.',
    );
  if (outcome.truncated)
    caveats.push(
      'The page is very long. We read the first 2 MB, so an app near the end may be missing.',
    );

  return assemble(api, {
    domain: outcome.domain,
    name: known?.display_name ?? outcome.domain,
    visitUrl: `https://${outcome.domain}/`,
    source: 'live',
    checkedAt: outcome.checked_at,
    storeHref,
    reading: theme,
    noTheme: noThemeReason(reading),
    slugs: [...new Set(pages.values())],
    otherSlugs: found.filter((slug) => !pages.has(slug)),
    appsState: reading.apps === null ? 'no-rules' : 'read',
    preview: known?.preview ?? null,
    printed: printedFacts(outcome, theme),
    caveats,
  });
}

type Readable = Exclude<Extract<LiveOutcome, { status: 'read' }>['reading'], { kind: 'other' }>;

function noThemeReason(reading: Readable): string {
  if (reading.kind === 'storefront')
    return 'It is a Shopify store, but its home page does not say which theme it uses.';
  return reading.hydrogen
    ? 'It is built with Hydrogen, Shopify’s kit for custom storefronts. The pages are the team’s own code, so there is no theme to name or buy.'
    : 'Its pages load files from Shopify but are not built with a theme. Most likely a team built its own pages on top of Shopify.';
}

/** The lines anyone can find in the page source, so the answer can be checked by hand. */
function printedFacts(
  outcome: Extract<LiveOutcome, { status: 'read' }>,
  theme: ThemeReading | null,
): AnswerFact[] {
  const reading = outcome.reading;
  if (reading.kind !== 'storefront' || !reading.theme || !theme) return [];
  const id = theme.theme_store_id;
  return [
    {
      label: 'schema_name',
      value: theme.name ?? (reading.theme.schema_name ? 'A name only the store uses' : 'Empty'),
    },
    { label: 'schema_version', value: theme.version ?? 'Empty' },
    {
      label: 'theme_store_id',
      value: id === null ? 'null (not from the Theme Store)' : String(id),
    },
    {
      label: 'name',
      value: theme.renamed
        ? 'A label the store made up for its copy'
        : theme.name
          ? 'Same as the theme'
          : 'The store’s own label',
    },
  ];
}

// ---------------------------------------------------------------------------------------------
// Shared assembly
// ---------------------------------------------------------------------------------------------
interface Parts {
  domain: string;
  name: string;
  visitUrl: string;
  source: DetectorAnswer['source'];
  checkedAt: string;
  storeHref: string | null;
  reading: ThemeReading | null;
  /** Why there is no theme name, when `reading` is null. */
  noTheme: string;
  slugs: string[];
  otherSlugs: string[];
  appsState: DetectorAnswer['appsState'];
  preview: ScreenshotThumb | null;
  printed: AnswerFact[];
  caveats: string[];
}

async function assemble(api: ApiClient, p: Parts): Promise<DetectorAnswer> {
  const r = p.reading;
  const nameSlug = r?.kind === 'named' && r.name ? r.name.toLowerCase().replace(/ /g, '-') : null;
  const [detail, sameName, appsRes] = await Promise.all([
    r?.slug ? api.getTheme({ slug: r.slug, stores_limit: 0 }).catch(() => null) : null,
    nameSlug
      ? api
          .listStores({ theme: nameSlug, scope: 'curated', sort: 'best', limit: 24, facets: false })
          .catch(() => null)
      : null,
    p.slugs.length
      ? api.listApps({ slugs: p.slugs.slice(0, 100), limit: 100, facets: false }).catch(() => null)
      : null,
  ]);
  const theme = detail?.data ?? null;
  const apps = appsRes?.data.items ?? [];
  const jobs = groupByJob(apps);
  const otherApps = p.otherSlugs.map(detectedName).sort((x, y) => x.localeCompare(y));

  const siblings = (theme ? siblingsOnTheme(theme) : siblingsByName(sameName?.data.items ?? []))
    .filter((s) => s.domain !== p.domain && !s.preview.is_placeholder)
    .slice(0, SIBLINGS);
  const total = theme ? theme.theme.usage.stores : (sameName?.meta.pagination?.total ?? 0);
  const themeName = r?.name ?? null;
  const appNames = jobs.map((j) => j.apps[0]!.short_name);

  return {
    kind: 'answer',
    domain: p.domain,
    name: p.name,
    visitUrl: p.visitUrl,
    source: p.source,
    checkedAt: p.checkedAt,
    storeHref: p.storeHref,
    canRecheck: p.source === 'catalog',
    headline: headlineFor(p.name, r),
    summary: [
      themeSentence(p, theme, total),
      appSentence(
        p.source === 'live' && p.name === p.domain ? 'The store' : p.name,
        apps.length + otherApps.length,
        appNames,
        p.appsState,
      ),
    ].filter((s): s is string => !!s),
    tags: [
      ...(r
        ? [
            {
              label: 'Theme',
              value: themeName ? [themeName, r.version].filter(Boolean).join(' ') : 'Custom',
              href: theme?.theme.href ?? null,
            },
          ]
        : []),
      ...jobs.map((j) => ({
        label: j.tag,
        value: j.apps[0]!.short_name,
        href: j.apps[0]!.href,
      })),
    ],
    facts: themeFacts(theme, r),
    theme: themeName
      ? { name: themeName, href: theme?.theme.href ?? null, slug: r?.slug ?? null }
      : null,
    jobs,
    otherApps,
    appCount: apps.length + otherApps.length,
    appsState: p.appsState,
    preview: p.preview && !p.preview.is_placeholder ? p.preview : null,
    siblings: {
      items: siblings,
      total,
      href: theme
        ? `${theme.theme.href}/stores`
        : nameSlug && total > 1
          ? `/stores?theme=${encodeURIComponent(nameSlug)}`
          : null,
    },
    comparisons: (theme?.comparisons ?? []).slice(0, 3),
    printed: p.printed,
    caveats: p.caveats,
  };
}

function headlineFor(name: string, r: ThemeReading | null): string {
  if (!r) return `${name} does not show a theme`;
  if (r.kind === 'own') return `${name} runs a theme of its own`;
  if (r.kind === 'custom') return `${name} runs a custom theme`;
  return `${name} runs ${r.name}`;
}

function themeSentence(p: Parts, theme: ThemeDetail | null, others: number): string {
  const r = p.reading;
  if (!r) return p.noTheme;
  const renamed = r.renamed ? ' The store gave its copy another name.' : '';
  if (theme) {
    const { name, price } = theme.theme;
    const vendor = theme.theme.vendor;
    const by = vendor ? ` by ${vendor}` : '';
    if (price.is_free) return `${name} is a free theme${by}.${renamed}`;
    return `${name} is a paid theme${by}${price.cents ? `. It costs ${formatPrice(price.cents)} once` : ''}.${renamed}`;
  }
  switch (r.kind) {
    case 'own':
      return 'The theme carries the store’s own name, so it was most likely built or heavily changed for this store. You cannot buy it.';
    case 'custom':
      return 'The theme has no public name. That usually means an agency or the store’s own team built it, so you cannot buy it.';
    default:
      return others > 1
        ? `We have seen ${r.name} on ${pluralize(others, 'store')}, but have no page about the theme yet, so we cannot tell you its price.${renamed}`
        : `We have no page about ${r.name} yet, so we cannot tell you its price.${renamed}`;
  }
}

function appSentence(
  who: string,
  count: number,
  names: string[],
  state: DetectorAnswer['appsState'],
): string | null {
  if (state === 'no-rules') return null;
  if (count === 0) return 'We could not name any apps on its home page.';
  if (count <= 3 && names.length === count) return `${who} also runs ${joinList(names)}.`;
  const lead = names.slice(0, 3);
  return lead.length
    ? `${who} also runs ${pluralize(count, 'app')} we can name, among them ${joinList(lead)}.`
    : `${who} also runs ${pluralize(count, 'app')} we can name.`;
}

function themeFacts(theme: ThemeDetail | null, r: ThemeReading | null): AnswerFact[] {
  if (!r) return [];
  const facts: AnswerFact[] = [];
  if (theme) {
    const t = theme.theme;
    if (t.price.cents !== null)
      facts.push({
        label: 'Price',
        value: t.price.cents === 0 ? 'Free' : `${formatPrice(t.price.cents)}, paid once`,
      });
    if (t.vendor)
      facts.push({
        label: 'Made by',
        value: t.vendor,
        ...(t.vendor_info ? { href: t.vendor_info.href } : {}),
      });
  }
  if (r.version) facts.push({ label: 'Version here', value: r.version });
  const store = theme?.theme_store;
  if (store?.version)
    facts.push({
      label: 'Newest version',
      value: `${store.version} on ${formatDate(store.checked_at)}`,
    });
  if (store?.review_positive_pct !== null && store?.review_count)
    facts.push({
      label: 'Theme Store reviews',
      value: `${store.review_positive_pct}% positive of ${store.review_count.toLocaleString('en-US')}`,
    });
  if (theme)
    facts.push({
      label: 'How common',
      value: `${theme.theme.usage.stores.toLocaleString('en-US')} of the ${theme.theme.usage.denominator.toLocaleString('en-US')} stores we picked`,
    });
  return facts;
}

const siblingsOnTheme = (theme: ThemeDetail): Sibling[] =>
  theme.curated_stores.flatMap(({ store, pages }) => {
    const preview = pages.find((page) => page.page_type === 'home')?.desktop;
    return preview
      ? [{ domain: store.domain, name: store.display_name, href: store.href, preview }]
      : [];
  });
const siblingsByName = (stores: StoreListItem[]): Sibling[] =>
  stores.flatMap((s) =>
    s.preview ? [{ domain: s.domain, name: s.display_name, href: s.href, preview: s.preview }] : [],
  );

/** What people ask about first: the order of the tags and of the list. The rest follows by use. */
const JOB_ORDER = [
  'email-and-sms',
  'reviews',
  'subscriptions',
  'loyalty-and-rewards',
  'upsell-and-bundles',
  'search-and-merchandising',
  'chat-and-support',
  'wishlist-and-back-in-stock',
  'video-and-ugc',
  'popups-and-social-proof',
  'shipping-and-returns',
  'currency-and-translation',
  'payments-and-bnpl',
];

function groupByJob(apps: AppListItem[]): AppJob[] {
  const jobs = new Map<string, AppJob>();
  for (const app of apps) {
    const slug = app.category?.slug ?? '';
    const job = jobs.get(slug) ?? {
      name: jobWords(app.category).title,
      tag: jobWords(app.category).tag,
      href: app.category?.href ?? null,
      apps: [],
    };
    job.apps.push(app);
    jobs.set(slug, job);
  }
  const rank = (slug: string) => {
    const i = JOB_ORDER.indexOf(slug);
    return slug === '' ? 100 : i < 0 ? 99 : i;
  };
  return [...jobs]
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([, job]) => ({
      ...job,
      apps: job.apps.sort(
        (a, b) => b.usage.stores - a.usage.stores || a.slug.localeCompare(b.slug),
      ),
    }));
}

/** Captured stores on a theme we have a page for, no theme twice until each had its turn. */
export function pickTryStores(stores: readonly StoreListItem[], count: number): StoreListItem[] {
  const usable = stores.filter((s) => s.preview && !s.preview.is_placeholder && s.theme.theme);
  const seen = new Set<string>();
  const first: StoreListItem[] = [];
  const rest: StoreListItem[] = [];
  for (const s of usable) {
    const theme = s.theme.theme!.slug;
    if (seen.has(theme)) rest.push(s);
    else {
      seen.add(theme);
      first.push(s);
    }
  }
  return [...first, ...rest].slice(0, count);
}
