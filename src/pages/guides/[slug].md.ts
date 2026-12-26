/** The guide as text, at /guides/<slug>.md. The page renders first, so both say the same. */
import type { APIRoute } from 'astro';
import { lowercaseHref } from '~/lib/seo';
import { guideDoc } from '~/server/markdown/guide';
import { respond } from '~/server/markdown/respond';

export const prerender = false;

export const GET: APIRoute = async ({ params, site, url, rewrite }) => {
  const lowercase = lowercaseHref(url);
  if (lowercase) return respond({ redirect: lowercase }, url.origin);
  const { origin } = site ?? url;
  const render = async (path: string) => {
    const page = await rewrite(path);
    return page.ok ? page.text() : null;
  };
  return respond(await guideDoc(params.slug ?? '', origin, render), origin);
};
