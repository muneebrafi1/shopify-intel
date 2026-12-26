/**
 * Turns a built document into a response. The text version is for assistants and people who ask for
 * it; search engines index the page, so every one says noindex and names its page as canonical.
 */
import type { Built } from './doc';

/** As fresh as the pages themselves, so a removed store leaves both at the same time. */
export const PAGE_CACHE = 'public, max-age=60, s-maxage=600';

export function markdownHeaders(path: string, origin: string): Record<string, string> {
  return {
    'Content-Type': 'text/markdown; charset=utf-8',
    'Cache-Control': PAGE_CACHE,
    'X-Robots-Tag': 'noindex',
    Link: `<${new URL(path, origin).href}>; rel="canonical"`,
  };
}

export function respond(built: Built, origin: string): Response {
  if (!built)
    return new Response('No such page.\n', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' },
    });
  if ('redirect' in built)
    return new Response(null, { status: 301, headers: { Location: built.redirect } });
  return new Response(built.body, { headers: markdownHeaders(built.path, origin) });
}
