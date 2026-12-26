/**
 * /<INDEXNOW_KEY>.txt answers with the key, so search engines know that an IndexNow message comes
 * from this site (docs/SEO.md). Any other .txt address is a 404; without the variable all are.
 */
import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { isIndexNowKey } from '~/lib/indexnow';

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
  const key = env.INDEXNOW_KEY;
  const found = isIndexNowKey(key) && params.key === key;
  return new Response(found ? key : 'Not found\n', {
    status: found ? 200 : 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' },
  });
};
