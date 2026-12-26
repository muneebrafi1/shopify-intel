import type { APIRoute } from 'astro';

export const prerender = true;

// Pre-launch previews are built with PUBLIC_NOINDEX=1: nothing may be crawled or indexed.
const NOINDEX = import.meta.env.PUBLIC_NOINDEX === '1';

/** Named so nobody has to guess: assistants may read the site and link to it (docs/SEO.md). */
const AI_CRAWLERS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'meta-externalagent',
  'CCBot',
];

const RULES = [
  '# Not pages',
  'Disallow: /admin',
  'Disallow: /account',
  'Disallow: /auth/',
  'Disallow: /api/',
  'Disallow: /go/',
  'Disallow: /home/',
  '# A visit here checks a store on the spot, or searches',
  'Disallow: /theme-detector?',
  'Disallow: /search?',
  '# Two filters at once: endless combinations of the same lists',
  'Disallow: /*?*&',
  '# The next page of a list, and links that say where a visitor came from',
  'Allow: /*?cursor=',
  'Allow: /*?utm_',
];

export const GET: APIRoute = ({ site }) => {
  const origin = site?.origin ?? '';
  const body = NOINDEX
    ? ['User-agent: *', 'Disallow: /', '']
    : [
        'User-agent: *',
        ...AI_CRAWLERS.map((name) => `User-agent: ${name}`),
        ...RULES,
        '',
        `Sitemap: ${origin}/sitemap.xml`,
        '',
      ];
  return new Response(body.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
