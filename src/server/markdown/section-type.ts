/** /sections/<type>.md: how stores build one part of a page, from our captures. */
import { GUIDES } from '~/components/sections/guides';
import { formatCount, pluralize } from '~/lib/format';
import { DEVICES, PAGE_TYPES, SECTION_TYPES, type SectionType } from '~/lib/taxonomy';
import { ORDER_PAGES, sectionOrder } from '~/server/open-data/inputs';
import {
  countedOn,
  optional,
  orNull,
  pct,
  renderDoc,
  sampleDates,
  type Built,
  type Ctx,
} from './doc';
import { linker, list, mark, section, table } from './md';

const EXAMPLES = 24;

const isType = (slug: string): slug is SectionType => SECTION_TYPES.some((t) => t.slug === slug);
const pageName = (slug: string) => PAGE_TYPES.find((p) => p.slug === slug)?.name ?? slug;
const screen = (slug: string) =>
  slug === 'mobile' ? 'Phone' : (DEVICES.find((d) => d.slug === slug)?.name ?? slug);

export async function sectionTypeDoc({ api, origin }: Ctx, type: string): Promise<Built> {
  if (!isType(type)) return null;
  const res = await orNull(api.getSectionType({ type }));
  if (!res) return null;
  const { section_type: info, devices, pages, before, after } = res.data;
  const main = pages[0];
  const counted = ORDER_PAGES.find((p) => p === main?.page_type);
  const [listed, anatomy] = await Promise.all([
    optional(api.listSections({ type, sort: 'mixed', limit: EXAMPLES })),
    counted ? optional(api.getPageAnatomy(sectionOrder(counted, 'desktop'))) : null,
  ]);

  const link = linker(origin);
  const guide = GUIDES[type];
  const desktop = devices.find((d) => d.device === 'desktop');
  const examples = listed?.data.items ?? [];
  const total = listed?.meta.pagination?.total ?? info.stores;
  const captured = anatomy?.data.sample;
  const answer = [
    guide?.intro ?? info.description,
    main
      ? `We found ${guide?.one ?? `a ${info.name.toLowerCase()} section`} on ${formatCount(main.with_section)} of the ${formatCount(main.captured)} ${pageName(main.page_type).toLowerCase()} pages we captured on a desktop. On a typical one it is number ${main.position} of ${main.of} sections from the top.`
      : `We have it from ${pluralize(info.stores, 'store')}.`,
    desktop ? `Half of them are taller than ${formatCount(desktop.height.p50)} px.` : '',
  ];

  return renderDoc({
    origin,
    path: info.href,
    title: guide?.heading ?? `${info.name} examples`,
    answer: answer.filter(Boolean).join(' '),
    dates: [
      captured?.captured_from && captured.captured_to
        ? `Pages captured: ${sampleDates({ from: captured.captured_from, to: captured.captured_to })}`
        : countedOn(res.meta.data_as_of),
    ],
    json: `/api/v1/section-types/${type}`,
    body: [
      section(
        'Where it sits',
        table(
          [
            'Page',
            'Captured on a desktop',
            'With it',
            'Share',
            'Usual place from the top',
            'Sections',
          ],
          pages.map((p) => [
            pageName(p.page_type),
            p.captured,
            p.with_section,
            pct(p.captured > 0 ? p.with_section / p.captured : 0),
            p.position,
            p.of,
          ]),
        ),
        list([
          before.length
            ? `Most often right above it: ${before.map((x) => x.type.name).join(', ')}`
            : null,
          after.length
            ? `Most often right below it: ${after.map((x) => x.type.name).join(', ')}`
            : null,
        ]),
      ),
      section(
        'How tall it is',
        table(
          [
            'Screen',
            'Captured',
            'A quarter are under',
            'Half are under',
            'Three quarters are under',
          ],
          devices.map((d) => [
            screen(d.device),
            d.count,
            `${formatCount(d.height.p25)} px`,
            `${formatCount(d.height.p50)} px`,
            `${formatCount(d.height.p75)} px`,
          ]),
        ),
      ),
      section(
        'How to get it right',
        guide?.job,
        list((guide?.tips ?? []).map((t) => mark`**${t.title}.** ${t.body}`)),
      ),
      section(
        `Real examples${total > examples.length ? `, ${examples.length} of ${formatCount(total)}` : ''}`,
        table(
          ['Store', 'Page', 'Screen', 'Theme', 'Drawn by', 'Look at it'],
          examples.map((s) => [
            link(s.store.display_name, s.store.href),
            pageName(s.page_type),
            screen(s.device),
            s.theme ? link(s.theme.name, s.theme.href) : null,
            s.app ? link(s.app.short_name, s.app.href) : null,
            link('picture and details', s.href),
          ]),
        ),
      ),
    ],
    counted: [
      'Counted on our own captures of the pages of stores we picked by hand, one example per store in the list. The stores lean to well-known brands.',
      'Pictures show each store’s page on the day we captured it. The store owns its page.',
    ],
  });
}
