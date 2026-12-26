/** /data/<table>.csv and /data/<table>.json: the downloads offered on /data. */
import type { APIRoute } from 'astro';
import { lowercaseHref } from '~/lib/seo';
import { api } from '~/server/api';
import { PAGE_CACHE } from '~/server/markdown/respond';
import { fileName, toCsv, toJson } from '~/server/open-data/format';
import { buildTable, isTableSlug } from '~/server/open-data/tables';

export const prerender = false;

const TYPES = { csv: 'text/csv; charset=utf-8', json: 'application/json; charset=utf-8' } as const;

export const GET: APIRoute = async ({ params, site, url, redirect }) => {
  const lowercase = lowercaseHref(url);
  if (lowercase) return redirect(lowercase, 301);
  const [, slug = '', ext] = /^([a-z-]+)\.(csv|json)$/.exec(params.file ?? '') ?? [];
  const { origin } = site ?? url;
  const table = isTableSlug(slug) ? await buildTable(api, slug, origin) : null;
  if (!table || (ext !== 'csv' && ext !== 'json'))
    return new Response('No such file.\n', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' },
    });
  return new Response(ext === 'csv' ? toCsv(table) : toJson(table, origin), {
    headers: {
      'Content-Type': TYPES[ext],
      // A click saves the CSV; the JSON opens, so it can be read before it is fetched by a script.
      'Content-Disposition': `${ext === 'csv' ? 'attachment' : 'inline'}; filename="${fileName(table, ext)}"`,
      'Cache-Control': PAGE_CACHE,
      'Access-Control-Allow-Origin': '*',
      // The page is what should be found; the files belong to it.
      'X-Robots-Tag': 'noindex',
      Link: `<${new URL('/data', origin).href}>; rel="canonical"`,
    },
  });
};
