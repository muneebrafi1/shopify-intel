/**
 * Serves one sitemap: the copy built with the page cache, else a live one from D1. The cached
 * copy says which origin it was built for, so a rebuild for the preview never puts the preview's
 * addresses into the live site's sitemap.
 */
import { env } from 'cloudflare:workers';
import { d1Db } from './db/d1.ts';
import { readPageCache } from './page-cache.ts';
import { buildSitemap, buildSitemapIndex, isSitemapName } from './repo/sitemap.ts';

export async function serveSitemap(name: string, origin: string): Promise<Response> {
  const cached = await readPageCache<{ xml: string; origin?: string }>(
    env.MEDIA ?? null,
    'sitemaps',
    name,
  );
  const xml = cached
    ? cached.origin && cached.origin !== origin
      ? cached.xml
          .replaceAll(`<loc>${cached.origin}/`, `<loc>${origin}/`)
          .replaceAll(`<image:loc>${cached.origin}/`, `<image:loc>${origin}/`)
      : cached.xml
    : isSitemapName(name)
      ? await buildSitemap(d1Db(env.DB), name, origin)
      : await buildSitemapIndex(d1Db(env.DB), origin);
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=3600',
    },
  });
}
