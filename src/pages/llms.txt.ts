/**
 * /llms.txt: what this site is and where things are, in plain markdown for AI assistants
 * (llmstxt.org). Short on purpose; the numbers come from the same data as the pages.
 */
import type { APIRoute } from 'astro';
import { scanDates } from '~/components/guides/evidence';
import { GUIDES, guideHref } from '~/components/guides/registry';
import { SITE_NAME } from '~/config/site';
import { api } from '~/server/api';
import { formatDate } from '~/lib/format';

export const prerender = false;

const NOINDEX = import.meta.env.PUBLIC_NOINDEX === '1';

export const GET: APIRoute = async ({ site, url }) => {
  if (NOINDEX) return new Response('Not found', { status: 404 });
  const abs = (path: string) => new URL(path, site ?? url).href;
  const link = (path: string, label: string, text: string) => `- [${label}](${abs(path)}): ${text}`;
  const [{ data: meta }, { data: insights }] = await Promise.all([
    api.getMeta({}),
    api.getInsights({}),
  ]);
  const n = (x: number) => x.toLocaleString('en-US');
  const { themes, apps } = meta.counts;
  const { stores, scanned_to } = insights.sample;

  const body = `# ${SITE_NAME}

> ${SITE_NAME} shows which theme and apps real Shopify stores run, page by page. It covers ${n(stores)} stores picked by hand, ${n(themes)} themes and ${n(apps)} apps. Stores scanned ${scanDates(insights)}. Not affiliated with Shopify.

## How the data was collected

- We open a store's public pages, read what they load, and match it against known signs of themes and apps. We never sign in or buy anything.
- Shares are shares of the ${n(stores)} stores we picked, or of one industry among them. The sample leans to well-known brands, so never quote a share as "of all Shopify stores".
- We can only see apps that leave a trace on public pages. "Not found" does not mean "not used".
- App prices and ratings come from the Shopify App Store and theme prices from the Shopify Theme Store, each with the date we read them.
- Method and limits: ${abs('/methodology')}

## Look something up

${[
  link(
    '/theme-detector',
    'Theme detector',
    'the theme and apps of any Shopify store, from its address.',
  ),
  link(
    '/theme-finder',
    'Theme finder',
    'themes ranked by use among stores that sell the same thing.',
  ),
  link(
    '/stores',
    'Stores',
    'one page per store, at /stores/<domain>: its theme, its apps by job, its pages.',
  ),
  link(
    '/themes',
    'Themes',
    'one page per theme, at /themes/<name>: price, share, who picks it, stores on it.',
  ),
  link(
    '/apps',
    'Apps',
    'one page per app, at /apps/<name>: price, rating, share, stores running it.',
  ),
  link(
    '/apps/categories',
    'App categories',
    'the most used apps for each job, such as reviews or email.',
  ),
  link('/compare', 'Comparisons', 'two apps or two themes side by side, and when to pick which.'),
  link('/alternatives', 'Alternatives', 'other apps or themes for the same job.'),
  link(
    '/sections',
    'Page sections',
    'real heroes, buy boxes, reviews and more, cut from store pages.',
  ),
  link('/teardowns', 'Teardowns', 'single stores taken apart, with notes on their pages.'),
].join('\n')}

## By industry

${insights.industries
  .map((i) => link(i.href, i.name, `themes and apps of ${n(i.stores)} hand-picked stores.`))
  .join('\n')}

## Guides

${GUIDES.map((g) => link(guideHref(g.slug), g.seoTitle, g.summary)).join('\n')}

## API and MCP server

- Free, read-only, no key. JSON at ${abs('/api/v1')}, described by ${abs('/api/v1/openapi.json')}.
- MCP server (Streamable HTTP, POST only): ${abs('/mcp')}
- Useful calls: /api/v1/stores/<domain>, /api/v1/insights?category=jewelry, /api/v1/apps/<name>, /api/v1/search?q=<words>
- Every answer carries its sources and their dates. Documentation: ${abs('/developers')}

## How to cite

Say "${SITE_NAME}, ${formatDate(scanned_to)}", link to the page you used, and give the sample with the number, for example "of ${n(stores)} hand-picked stores". Terms: ${abs('/terms')}
`;
  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=3600',
    },
  });
};
