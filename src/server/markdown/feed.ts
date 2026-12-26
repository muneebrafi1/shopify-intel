/**
 * /feed.xml (Atom): new guides and teardowns, for readers and for services that watch a site. The
 * dates are the ones of the text. Numbers inside a guide move with every scan; that is no news.
 */
import { GUIDES, guideHref } from '~/components/guides/registry';
import { SITE_NAME } from '~/config/site';
import type { ApiClient } from '~/server/api/v1/client';

export interface FeedEntry {
  path: string;
  title: string;
  summary: string;
  /** YYYY-MM-DD */
  published: string;
  updated: string;
  kind: 'Guide' | 'Teardown';
}

const escape = (text: string): string =>
  text
    // Control characters are not allowed in XML at all.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const stamp = (day: string): string => `${day.slice(0, 10)}T00:00:00Z`;

export async function feedEntries(api: ApiClient): Promise<FeedEntry[]> {
  const { data } = await api.listTeardowns({});
  const teardowns = data.items.flatMap((t): FeedEntry[] =>
    t.published_at && !t.is_sample
      ? [
          {
            path: t.href,
            title: t.title,
            summary: t.dek ?? `How ${t.store.display_name} builds its pages.`,
            published: t.published_at.slice(0, 10),
            updated: t.published_at.slice(0, 10),
            kind: 'Teardown',
          },
        ]
      : [],
  );
  const guides = GUIDES.map((g): FeedEntry => ({
    path: guideHref(g.slug),
    title: g.seoTitle,
    summary: g.description,
    published: g.published,
    updated: g.updated,
    kind: 'Guide',
  }));
  return [...guides, ...teardowns].sort(
    (a, b) => b.updated.localeCompare(a.updated) || a.path.localeCompare(b.path),
  );
}

export function renderFeed(entries: readonly FeedEntry[], origin: string): string {
  const abs = (path: string) => escape(new URL(path, origin).href);
  return `${[
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">',
    `  <title>${escape(`${SITE_NAME}: guides and store teardowns`)}</title>`,
    '  <subtitle>What real Shopify stores run and how they build their pages.</subtitle>',
    `  <id>${abs('/feed.xml')}</id>`,
    `  <link rel="self" type="application/atom+xml" href="${abs('/feed.xml')}"/>`,
    `  <link rel="alternate" type="text/html" href="${abs('/guides')}"/>`,
    `  <updated>${stamp(entries[0]?.updated ?? '1970-01-01')}</updated>`,
    `  <author><name>${escape(SITE_NAME)}</name><uri>${abs('/')}</uri></author>`,
    `  <icon>${abs('/icon-192.png')}</icon>`,
    ...entries.flatMap((e) => [
      '  <entry>',
      `    <title>${escape(e.title)}</title>`,
      `    <id>${abs(e.path)}</id>`,
      `    <link rel="alternate" type="text/html" href="${abs(e.path)}"/>`,
      `    <link rel="alternate" type="text/markdown" href="${abs(`${e.path}.md`)}"/>`,
      `    <published>${stamp(e.published)}</published>`,
      `    <updated>${stamp(e.updated)}</updated>`,
      `    <category term="${e.kind}"/>`,
      `    <summary>${escape(e.summary)}</summary>`,
      '  </entry>',
    ]),
    '</feed>',
  ].join('\n')}\n`;
}
