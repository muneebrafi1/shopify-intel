/** /feed.xml: guides and teardowns as an Atom feed (src/server/markdown/feed.ts). */
import type { APIRoute } from 'astro';
import { api } from '~/server/api';
import { feedEntries, renderFeed } from '~/server/markdown/feed';
import { PAGE_CACHE } from '~/server/markdown/respond';

export const prerender = false;

export const GET: APIRoute = async ({ site, url }) =>
  new Response(renderFeed(await feedEntries(api), (site ?? url).origin), {
    headers: {
      'Content-Type': 'application/atom+xml; charset=utf-8',
      'Cache-Control': PAGE_CACHE,
    },
  });
