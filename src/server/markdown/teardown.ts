/** /teardowns/<slug>.md: our own article about one store, with the notes from its pages. */
import { formatDate, pluralize, storeDisplayName } from '~/lib/format';
import { PAGE_TYPES } from '~/lib/taxonomy';
import { TRACE_NOTE, orNull, readOn, renderDoc, type Built, type Ctx } from './doc';
import { absolute, linker, list, mark, raw, section } from './md';

/** Our articles link to pages of this site by path. */
const withOrigin = (text: string, origin: string): string =>
  text.replace(/\]\((\/[^)\s]*)\)/g, (whole, path: string) => {
    const url = absolute(path, origin);
    return url ? `](${url})` : whole;
  });

export async function teardownDoc({ api, origin }: Ctx, slug: string): Promise<Built> {
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) return null;
  const res = await orNull(api.getTeardown({ slug }));
  if (!res) return null;
  const { teardown, store: detail, notes } = res.data;
  const { store } = detail;
  const name = storeDisplayName(store.name, store.domain);
  const link = linker(origin);
  const theme = store.theme.theme;
  const captured = detail.pages
    .flatMap((p) => [p.screenshots.desktop, p.screenshots.mobile])
    .flatMap((s) => (s && !s.is_placeholder && s.captured_at ? [s.captured_at] : []))
    .sort()
    .pop();
  const pageName = (type: string) =>
    PAGE_TYPES.find((p) => p.slug === type)?.name.toLowerCase() ?? type;

  return renderDoc({
    origin,
    path: teardown.href,
    title: teardown.title,
    answer: teardown.dek ?? `How ${name} builds its pages.`,
    dates: [
      teardown.published_at ? `Published: ${formatDate(teardown.published_at)}` : null,
      readOn('Store', detail.detection.last_seen),
      captured ? `Pages captured: ${formatDate(captured)}` : null,
    ],
    json: `/api/v1/teardowns/${teardown.slug}`,
    body: [
      section(
        'The store',
        list([
          mark`Store: ${link(name, store.href)} (${store.domain})`,
          mark`Theme: ${theme ? link(theme.name, theme.href) : store.theme.label}`,
          `Apps we could detect: ${detail.apps.total}`,
          store.category ? mark`Sells: ${link(store.category.name, store.category.href)}` : null,
        ]),
      ),
      section(
        `${pluralize(notes.length, 'note')} from its pages`,
        list(
          notes.map(
            (n) =>
              mark`**${n.title}** (${pageName(n.page_type)} page, ${n.device === 'mobile' ? 'phone' : 'desktop'}, ${n.section_type.name.toLowerCase()}): ${raw(withOrigin(n.body.replace(/\s+/g, ' ').trim(), origin))}`,
          ),
          { ordered: true },
        ),
      ),
      raw(withOrigin(teardown.body_md.trim(), origin)),
    ],
    counted: [
      'Written by us from the public pages of the store on the days above. The store had no part in it.',
      TRACE_NOTE,
    ],
  });
}
