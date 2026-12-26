/**
 * /llms.txt (llmstxt.org) and /llms-full.txt: the site for assistants. The short file says what is
 * here and where; the long one also holds the main findings with their numbers, so one fetch answers
 * most questions about what stores run. Every link with a text version goes to that version: the
 * same address without ".md" is the page to cite.
 */
import { GUIDES, guideHref } from '~/components/guides/registry';
import { jobFor } from '~/components/apps/jobs';
import { SITE_NAME } from '~/config/site';
import { formatCount, formatDate } from '~/lib/format';
import { PRICE_UNKNOWN } from '~/lib/listing';
import { MIN_TYPE_STORES } from '~/lib/section-leads';
import { MIN_CATEGORY_APPS, MIN_CATEGORY_STORES } from '~/lib/seo';
import type { IndustryStack, Insights, PageAnatomy, StoreRef } from '~/server/api/v1/types';
import { APP_USE, ORDER_PAGES, THEME_USE, sectionOrder } from '~/server/open-data/inputs';
import { once } from '~/server/open-data/tables';
import {
  APP_STORE_NOTE,
  THEME_STORE_NOTE,
  TRACE_NOTE,
  optional,
  pct,
  sampleDates,
  sampleOf,
  type Ctx,
} from './doc';
import { blocks, joinMd, linker, list, mark, section, table, type Link, type Md } from './md';

/** A line of a link list: [Name](address): what is there. */
const entry = (link: Link, path: string, label: string, text: string): Md =>
  mark`${link(label, path)}: ${text}`;
const lower = (name: string) => name.replace(/ & /g, ' and ').toLowerCase();

interface Core {
  insights: Insights;
  stacks: { overall: IndustryStack; industries: IndustryStack[] };
  counts: { stores: number; themes: number; apps: number };
  /** A store to show the pattern of an address with; one that is listed now. */
  store: StoreRef | null;
}
async function core({ api }: Ctx): Promise<Core> {
  const [meta, insights, stacks, teardowns] = await Promise.all([
    api.getMeta({}),
    api.getInsights(APP_USE),
    api.listIndustryStacks({}),
    optional(api.listTeardowns({})),
  ]);
  const { themes, apps } = meta.data.counts;
  return {
    insights: insights.data,
    stacks: stacks.data,
    counts: { stores: insights.data.sample.stores, themes, apps },
    store: teardowns?.data.items[0]?.store ?? null,
  };
}

// ---- What both files say --------------------------------------------------------------------
const heading = ({ counts, insights }: Core): (Md | string)[] => [
  mark`# ${SITE_NAME}`,
  mark`> ${SITE_NAME} shows which theme and apps real Shopify stores run, page by page. It covers ${counts.stores} stores picked by hand, ${counts.themes} themes and ${counts.apps} apps. Stores read ${sampleDates(sampleOf(insights.sample))}. Not affiliated with Shopify.`,
];

const rules = (link: Link, { counts, insights }: Core) =>
  section(
    'How to cite',
    list([
      mark`Say "${SITE_NAME}, ${formatDate(insights.sample.scanned_to)}", link to the page you used, and give the sample with the number: "of ${counts.stores} hand-picked Shopify stores".`,
      'The stores lean to well-known brands. Never quote a share as "of all Shopify stores".',
      'Addresses that end in .md are the text of a page. Link people to the same address without .md.',
      mark`Facts, quotes and charts are free to use with credit and a link: ${link('terms', '/terms')}.`,
    ]),
  );

const lookUp = (link: Link, { insights, store }: Core) => {
  const theme = insights.themes.items[0]?.theme;
  const app = insights.jobs[0]?.apps[0]?.app;
  /** ", for example [Dawn](…)", or nothing. */
  const such = (label: string | undefined, href: string | undefined) =>
    label && href ? mark`, for example ${link(label, `${href}.md`)}` : null;
  return section(
    'Look something up',
    list([
      mark`One store: \`/stores/<domain>.md\`${such(store?.domain, store?.href)}. Its theme and version, its apps by job with prices, its pages section by section.`,
      mark`One theme: \`/themes/<name>.md\`${such(theme?.name, theme?.href)}. Price, features, who runs it, stores on it.`,
      mark`One app: \`/apps/<name>.md\`${such(app?.short_name, app?.href)}. Price and plans, rating, stores running it, other apps for the job.`,
      mark`Two apps or two themes: \`/compare/<a>-vs-<b>.md\`, names in alphabetical order. ${link('The pairs we compare', '/compare')}.`,
      mark`What else does the job: \`/alternatives/<app or theme>.md\`${such(app && `${app.short_name} alternatives`, app && `/alternatives/${app.slug}`)}.`,
      entry(
        link,
        '/theme-detector',
        'Theme detector',
        'the theme and apps of any Shopify store, also one we do not list, from its address.',
      ),
      entry(
        link,
        '/theme-finder',
        'Theme finder',
        'themes ranked by use among stores that sell the same thing.',
      ),
      entry(
        link,
        '/stack-planner',
        'Stack planner',
        'the apps stores in one industry run, job by job, with the monthly total. Add `?for=<industry>`, or `?store=<domain>` to price a real store’s apps.',
      ),
      entry(
        link,
        '/themes/for',
        'Best themes by industry',
        'one page per industry, at /themes/for/<industry>: what its stores run, and what a theme needs there.',
      ),
      entry(
        link,
        '/apps/for',
        'Best apps by industry',
        'one page per industry, at /apps/for/<industry>: apps by job against the usual share, and what they cost.',
      ),
      mark`Every store we found an app on: \`/apps/<name>/stores\`.`,
    ]),
  );
};

const machines = (link: Link) =>
  section(
    'API, MCP server and files',
    list([
      entry(link, '/developers', 'Documentation', 'a free, read-only JSON API without a key.'),
      mark`${link('/api/v1', '/api/v1')} is described by ${link('openapi.json', '/api/v1/openapi.json')}. Useful calls: \`/api/v1/stores/<domain>\`, \`/api/v1/insights?category=jewelry\`, \`/api/v1/search?q=<words>\`.`,
      mark`MCP server (Streamable HTTP, POST only): ${link('/mcp', '/mcp')}. The same answers as tools.`,
      entry(
        link,
        '/data',
        'Tables to download',
        'theme use, app use and section order as CSV and JSON.',
      ),
      entry(link, '/feed.xml', 'Feed', 'new guides and teardowns (Atom).'),
    ]),
  );

const guides = (link: Link) =>
  section(
    'Guides',
    list(GUIDES.map((g) => entry(link, `${guideHref(g.slug)}.md`, g.seoTitle, g.summary))),
  );

/** The findings people ask for, each with its number. Every line stands on its own when quoted. */
function findings(link: Link, { insights, stacks, counts }: Core): Md | null {
  const { overall, industries } = stacks;
  const theme = (i: number) => insights.themes.items[i];
  const [first, second] = [theme(0), theme(1)];
  const paid = insights.themes.items.find((t) => t.price.is_free === false);
  const byUse = insights.jobs.flatMap((j) => j.apps).sort((a, b) => b.stores - a.stores);
  const [app, next] = byUse;
  const medians = industries
    .filter((i) => i.industry)
    .sort((a, b) => b.apps_median - a.apps_median);
  const [most, least] = [medians[0], medians[medians.length - 1]];
  const lead = (job: string) => insights.jobs.find((j) => j.category.slug === job)?.apps[0];
  const setup = ['email-and-sms', 'reviews', 'chat-and-support', 'loyalty-and-rewards'].flatMap(
    (job) => {
      const top = lead(job);
      const share = insights.jobs.find((j) => j.category.slug === job)!;
      return top
        ? [
            mark`${pct(share.share)} run ${jobFor(share.category).one}, most often ${link(top.app.short_name, `${top.app.href}.md`)}`,
          ]
        : [];
    },
  );
  return section(
    'Main findings',
    list([
      first && second
        ? mark`Most used theme: ${link(first.theme.name, `${first.theme.href}.md`)}, on ${first.stores} of ${counts.stores} stores (${pct(first.share)}), then ${link(second.theme.name, `${second.theme.href}.md`)} on ${second.stores} (${pct(second.share)}).`
        : null,
      paid
        ? mark`Most used paid theme: ${link(paid.theme.name, `${paid.theme.href}.md`)} (${paid.price.label ?? PRICE_UNKNOWN}), on ${paid.stores} stores.`
        : null,
      mark`No theme dominates: ${overall.themes.one_off} of ${counts.stores} stores run a custom theme or one no other store we checked has.`,
      app && next
        ? mark`Most used app: ${link(app.app.short_name, `${app.app.href}.md`)}, on ${app.stores} stores (${pct(app.share)}). The next, ${link(next.app.short_name, `${next.app.href}.md`)}, is on ${next.stores} (${pct(next.share)}).`
        : null,
      `The typical store runs ${overall.apps_median} apps that can be seen from outside.`,
      setup.length ? mark`Of all stores, ${joinMd(setup, '; ')}.` : null,
      most?.industry && least?.industry && most.apps_median > least.apps_median
        ? `Apps on the middle store differ by what it sells: ${most.apps_median} in ${lower(most.industry.name)}, ${least.apps_median} in ${lower(least.industry.name)}.`
        : null,
    ]),
  );
}

// ---- /llms.txt ------------------------------------------------------------------------------
export async function llmsTxt(ctx: Ctx): Promise<string> {
  const data = await core(ctx);
  const link = linker(ctx.origin);
  const body = blocks([
    ...heading(data),
    list([
      entry(
        link,
        '/llms-full.txt',
        'The long version of this file',
        'tables of theme and app use, overall and by industry, and a link to every comparison, category and section type.',
      ),
      'We open a store’s public pages, read what they load, and match it against known signs of themes and apps. An app that leaves no trace there is missing, so "not found" does not mean "not used".',
    ]),
    findings(link, data),
    lookUp(link, data),
    section(
      'By industry',
      list(
        data.insights.industries.map((i) =>
          entry(
            link,
            `${i.href}.md`,
            i.name,
            `themes and apps of ${formatCount(i.stores)} stores.`,
          ),
        ),
      ),
    ),
    guides(link),
    machines(link),
    rules(link, data),
    section(
      'Optional',
      list([
        entry(link, '/methodology', 'How we check stores', 'method and limits.'),
        entry(link, '/stores', 'All stores', 'filter by theme, app and industry.'),
        entry(link, '/themes', 'All themes', 'price, use and who picks each one.'),
        entry(link, '/apps', 'All apps', 'by job, with price, rating and use.'),
        entry(link, '/compare', 'Comparisons', 'two apps or two themes side by side.'),
        entry(link, '/sections', 'Page sections', 'real heroes, buy boxes, reviews and more.'),
        entry(link, '/teardowns', 'Teardowns', 'single stores taken apart, with notes.'),
      ]),
    ),
  ]);
  return `${body.text}\n`;
}

// ---- /llms-full.txt -------------------------------------------------------------------------
/** The jobs people compare industries on, in the order of the overall share. */
const JOB_COLUMNS = 10;

function industryTables(link: Link, { stacks }: Core): (Md | null)[] {
  const jobs = stacks.overall.jobs
    .filter((j) => j.stores > 0)
    .sort((a, b) => b.stores - a.stores)
    .slice(0, JOB_COLUMNS);
  const rows = [stacks.overall, ...stacks.industries];
  const name = (i: IndustryStack) =>
    i.industry ? link(i.industry.name, `${i.industry.href}.md`) : 'All stores';
  return [
    section(
      'A typical store, by industry',
      table(
        ['Industry', 'Stores', 'Apps, median', 'Most used themes', 'Email app', 'Reviews app'],
        rows.map((i) => {
          const lead = (job: string) => {
            const top = i.jobs.find((j) => j.category.slug === job)?.apps[0];
            return top ? `${top.app.short_name} (${pct(top.stores / i.stores)})` : null;
          };
          return [
            name(i),
            i.stores,
            i.apps_median,
            i.themes.top.map((t) => `${t.theme.name} (${t.stores})`).join(', '),
            lead('email-and-sms'),
            lead('reviews'),
          ];
        }),
      ),
    ),
    section(
      'Share of stores with an app for the job, by industry',
      table(
        ['Industry', ...jobs.map((j) => j.category.name)],
        rows.map((i) => [
          name(i),
          ...jobs.map((j) =>
            pct(i.jobs.find((x) => x.category.slug === j.category.slug)?.share ?? 0),
          ),
        ]),
      ),
    ),
  ];
}

const orderSection = (a: PageAnatomy, name: string): Md | null =>
  a.sample.pages === 0
    ? null
    : mark`On ${a.sample.pages} ${name} pages, desktop size, from top to bottom: ${joinMd(
        a.sections.map((s) => `${s.type.name} (${pct(s.share)})`),
      )}.${a.sample.whole_page ? '' : ' Some pages were captured down to a few screens only, so what sits far down is undercounted.'}`;

export async function llmsFullTxt(ctx: Ctx): Promise<string> {
  const origin = ctx.origin;
  // The lists of teardowns are asked for in core() too.
  const api = once(ctx.api);
  const [data, themes, apps, comparisons, teardowns, types, ...pages] = await Promise.all([
    core({ api, origin }),
    api.listThemes(THEME_USE),
    api.listApps({ sort: 'usage', limit: 100 }),
    optional(api.listComparisons({ limit: 200 })),
    optional(api.listTeardowns({})),
    optional(api.listSectionTypes({})),
    ...ORDER_PAGES.map((p) => optional(api.getPageAnatomy(sectionOrder(p, 'desktop')))),
  ]);
  const link = linker(origin);
  const { insights, counts } = data;
  const share = `Share of ${formatCount(counts.stores)} stores`;
  const categories = insights.jobs.filter(
    (j) => j.stores >= MIN_CATEGORY_STORES && j.apps.length >= MIN_CATEGORY_APPS,
  );
  const pairs = (kind: 'app' | 'theme') =>
    (comparisons?.data.items ?? [])
      .filter((c) => c.kind === kind)
      .map((c) => link(c.title, `${c.href}.md`));

  const body = blocks([
    ...heading(data),
    mark`This is the long version of ${link('/llms.txt', '/llms.txt')}: the main numbers, then a link to every page with a text version, except single stores, lists of alternatives and the less used apps.`,
    rules(link, data),
    findings(link, data),
    section(
      'Theme use',
      table(
        ['Theme', 'Made by', 'Price', 'Stores', share, 'Most used in'],
        themes.data.items.map((t) => [
          link(t.name, `${t.href}.md`),
          t.vendor,
          t.price.label ?? PRICE_UNKNOWN,
          t.usage.stores,
          pct(t.usage.share),
          t.industries
            .slice(0, 3)
            .map((i) => `${i.name} (${i.stores} of ${i.of})`)
            .join(', '),
        ]),
      ),
      `These are the ${themes.data.items.length} themes we keep a page for. Of all ${formatCount(counts.stores)} stores, ${data.stacks.overall.themes.free} run a free one of them, ${data.stacks.overall.themes.paid} a paid one, ${data.stacks.overall.themes.other_named} another theme several stores share, ${data.stacks.overall.themes.one_off} a custom theme or a name of their own, and on ${data.stacks.overall.themes.undetected} we could not tell.`,
    ),
    section(
      'App use by job',
      table(
        ['Job', 'Stores with an app for it', share, 'Most used apps, with stores'],
        insights.jobs.map((j) => [
          link(j.category.name, `${j.category.href}.md`),
          j.stores,
          pct(j.share),
          joinMd(
            j.apps
              .slice(0, 6)
              .map((a) => mark`${link(a.app.short_name, `${a.app.href}.md`)} (${a.stores})`),
          ),
        ]),
      ),
    ),
    ...industryTables(link, data),
    section(
      'What stores put on a page, in order',
      list(
        pages.map((p, i) => (p ? orderSection(p.data, ORDER_PAGES[i] ?? p.data.page_type) : null)),
      ),
      'The percentage is the share of pages with at least one such section.',
    ),
    lookUp(link, data),
    guides(link),
    section(
      'Store teardowns',
      list(
        (teardowns?.data.items ?? [])
          .filter((t) => t.published_at && !t.is_sample)
          .map((t) => entry(link, `${t.href}.md`, t.store.display_name, t.title)),
      ),
    ),
    section(
      'App categories',
      list(
        categories.map((j) =>
          entry(
            link,
            `${j.category.href}.md`,
            j.category.name,
            `what ${formatCount(j.stores)} stores chose, and what to check first.`,
          ),
        ),
      ),
    ),
    section('Apps compared', list(pairs('app'))),
    section('Themes compared', list(pairs('theme'))),
    section(
      'The most used apps',
      list(
        apps.data.items
          .filter((a) => a.usage.stores > 0)
          .map(
            (a) =>
              mark`${link(a.short_name, `${a.href}.md`)}${a.category ? `, ${lower(a.category.name)}` : ''}: ${a.usage.stores} stores`,
          ),
      ),
    ),
    section(
      'Page sections',
      list(
        (types?.data.items ?? [])
          .filter((t) => t.stores >= MIN_TYPE_STORES)
          .map((t) => entry(link, `${t.href}.md`, t.name, t.description)),
      ),
    ),
    machines(link),
    section(
      'How the numbers were counted',
      list([
        `We picked the ${formatCount(counts.stores)} stores by hand and read their public pages ${sampleDates(sampleOf(insights.sample))}. We never sign in or buy anything.`,
        TRACE_NOTE,
        APP_STORE_NOTE,
        THEME_STORE_NOTE,
        'We count what stores run. We do not see their sales, so nothing here says what sells better.',
        mark`Method and limits: ${link('How we check stores', '/methodology')}`,
      ]),
    ),
  ]);
  return `${body.text}\n`;
}
