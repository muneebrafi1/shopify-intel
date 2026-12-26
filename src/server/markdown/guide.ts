/** /guides/<slug>.md: a guide's text and tables, read from the page itself (./html.ts). */
import { GUIDES, guideBySlug, guideHref } from '~/components/guides/registry';
import { formatDate } from '~/lib/format';
import { TRACE_NOTE, renderDoc, type Built } from './doc';
import { find, hasClass, parseHtml, toMarkdown } from './html';
import { linker, list, mark, raw, section } from './md';

/**
 * `render` gives the HTML of a path of this site, or null when there is no such page. The slots of
 * GuideLayout.astro are found by their class names; when one is missing the guide is not served as
 * text, rather than half of it.
 */
export async function guideDoc(
  slug: string,
  origin: string,
  render: (path: string) => Promise<string | null>,
): Promise<Built> {
  if (!GUIDES.some((g) => g.slug === slug)) return null;
  const guide = guideBySlug(slug);
  const html = await render(guideHref(slug));
  if (!html) return null;
  const page = parseHtml(html);
  const part = (name: string) => find(page, (e) => hasClass(e, name));
  const [answer, body, by, figure] = ['answer', 'body', 'by', 'figure'].map((n) =>
    part(`guide__${n}`),
  );
  if (!answer || !body) throw new Error(`Guide ${slug}: the page has no answer or no body`);
  const updated = by && find(by, (e) => e.tag === 'time')?.attrs.datetime;
  const sample = by && toMarkdown(by, origin).match(/Counted on [^.]+\./)?.[0];
  const link = linker(origin);

  return renderDoc({
    origin,
    path: guideHref(slug),
    title: guide.title,
    answer: raw(toMarkdown(answer, origin)),
    dates: [
      `Published: ${formatDate(guide.published)}`,
      updated ? `Updated: ${formatDate(updated)}` : null,
    ],
    body: [
      figure ? raw(toMarkdown(figure, origin)) : null,
      raw(toMarkdown(body, origin)),
      section(
        'Read next',
        list(
          guide.related
            .map(guideBySlug)
            .map((g) => mark`${link(g.title, guideHref(g.slug))}: ${g.summary}`),
        ),
      ),
    ],
    counted: [
      sample ? raw(sample) : null,
      'The stores lean to well-known brands, so never quote a share as "of all Shopify stores".',
      TRACE_NOTE,
    ],
  });
}
