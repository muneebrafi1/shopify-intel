import type { APIRoute } from 'astro';

export const prerender = true;

// Pre-launch previews are built with PUBLIC_NOINDEX=1: nothing may be crawled or indexed.
const NOINDEX = import.meta.env.PUBLIC_NOINDEX === '1';

/**
 * Assistants may read the site and link to it, on purpose (docs/SEO.md). They get the rules of
 * every other crawler; naming them leaves no doubt, and tells the owner which line to move to a
 * group of its own should that decision change. A crawler that is not named falls under "*".
 */
const AI_CRAWLERS = {
  // Build the search index an assistant quotes from, with a link to the page.
  search: [
    'OAI-SearchBot',
    'Claude-SearchBot',
    'PerplexityBot',
    'Amzn-SearchBot',
    'meta-webindexer',
    'DuckAssistBot',
  ],
  // Open a page because somebody asked about it.
  visitor: [
    'ChatGPT-User',
    'Claude-User',
    'Perplexity-User',
    'MistralAI-User',
    'Amzn-User',
    'meta-externalfetcher',
  ],
  // Collect text to train models. The two "Extended" names are permissions, not crawlers.
  training: [
    'GPTBot',
    'ClaudeBot',
    'Google-Extended',
    'Applebot-Extended',
    'Amazonbot',
    'meta-externalagent',
    'CCBot',
  ],
};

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
        `# For assistants: ${origin}/llms.txt, and the text of a page at its address plus .md`,
        'User-agent: *',
        ...Object.values(AI_CRAWLERS)
          .flat()
          .map((name) => `User-agent: ${name}`),
        ...RULES,
        '',
        `Sitemap: ${origin}/sitemap.xml`,
        '',
      ];
  return new Response(body.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
