/** The route behind every `<page>.md`: lowercase address, build, respond. */
import type { APIRoute } from 'astro';
import { lowercaseHref } from '~/lib/seo';
import { api } from '~/server/api';
import type { Built, Ctx } from './doc';
import { PAGE_CACHE, respond } from './respond';

export const markdownRoute =
  (param: string, build: (ctx: Ctx, value: string) => Promise<Built>): APIRoute =>
  async ({ params, site, url }) => {
    const lowercase = lowercaseHref(url);
    if (lowercase) return respond({ redirect: lowercase }, url.origin);
    const { origin } = site ?? url;
    return respond(await build({ api, origin }, params[param] ?? ''), origin);
  };

/** The two llms files. A preview that must stay out of search answers 404. */
export const llmsRoute =
  (build: (ctx: Ctx) => Promise<string>): APIRoute =>
  async ({ site, url }) => {
    if (import.meta.env.PUBLIC_NOINDEX === '1') return new Response('Not found', { status: 404 });
    const { origin } = site ?? url;
    return new Response(await build({ api, origin }), {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': PAGE_CACHE,
      },
    });
  };
