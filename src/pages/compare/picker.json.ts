/**
 * Every app and theme the comparison picker can name, and which pairs have a page. Asked for when
 * someone goes to the fields, so the page itself does not carry 550 names.
 */
import type { APIRoute } from 'astro';
import { usedApps } from '~/components/apps/data';
import { api } from '~/server/api';

/** [slug, name, what it is, icon] */
type Row = [slug: string, name: string, meta: string, icon?: string];
export interface PickerData {
  apps: Row[];
  themes: Row[];
  /** Canonical pairs, "judgeme-vs-yotpo". */
  pairs: string[];
}

export const GET: APIRoute = async () => {
  const [apps, themes, pairs] = await Promise.all([
    usedApps(0),
    api.listThemes({ limit: 100, sort: 'usage' }),
    api.listComparisons({ limit: 200 }),
  ]);
  const data: PickerData = {
    apps: apps.map((a) => [
      a.slug,
      a.short_name,
      a.category?.name ?? 'App',
      ...((a.icon_url ? [a.icon_url] : []) as [string?]),
    ]),
    themes: themes.data.items.map((t) => [
      t.slug,
      t.name,
      t.vendor ? `Theme by ${t.vendor}` : 'Theme',
    ]),
    pairs: pairs.data.items.map((p) => p.slug),
  };
  return new Response(JSON.stringify(data), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=600, s-maxage=3600',
      'X-Robots-Tag': 'noindex',
    },
  });
};
