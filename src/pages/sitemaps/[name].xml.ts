import type { APIRoute } from 'astro';
import { serveSitemap } from '~/server/sitemap-response';
import { isSitemapName } from '~/server/repo/sitemap';

export const prerender = false;

/** /sitemaps/<name>.xml, the files listed by /sitemap.xml (server/repo/sitemap.ts). */
export const GET: APIRoute = ({ params, site, url }) =>
  isSitemapName(params.name ?? '')
    ? serveSitemap(params.name as string, (site ?? url).origin)
    : new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });

export const HEAD: APIRoute = GET;
