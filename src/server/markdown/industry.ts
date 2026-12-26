/** /stores/category/<slug>.md: what stores in one line of business run. */
import { industryWord, jobDifferences } from '~/components/stores/industries';
import { INDUSTRY_PAGE } from '~/components/stores/inputs';
import { joinList } from '~/components/stores/words';
import { storeThemeTag } from '~/components/stores/query';
import { formatCount, pluralize } from '~/lib/format';
import { PRICE_UNKNOWN } from '~/lib/listing';
import {
  TRACE_NOTE,
  optional,
  orNull,
  outOf,
  pct,
  renderDoc,
  sampleDates,
  sampleNote,
  sampleOf,
  type Built,
  type Ctx,
} from './doc';
import { joinMd, linker, list, mark, section, table } from './md';

export async function industryDoc({ api, origin }: Ctx, slug: string): Promise<Built> {
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(slug)) return null;
  const res = await orNull(api.getInsights({ category: slug }));
  const industry = res?.data.industry;
  if (!res || !industry || industry.stores === 0) return null;
  const { data } = res;
  const [storesRes, stacks] = await Promise.all([
    optional(api.listStores({ ...INDUSTRY_PAGE, category: slug })),
    optional(api.listIndustryStacks({})),
  ]);

  const link = linker(origin);
  const n = data.sample.stores;
  const kind = `${industryWord(industry)} stores`;
  const Kind = kind.charAt(0).toUpperCase() + kind.slice(1);
  const sample = sampleOf(data.sample);
  const top = data.themes.items[0];
  const tied = data.themes.items.filter((t) => t.stores === top?.stores);
  const lead = (job: string) => data.jobs.find((j) => j.category.slug === job)?.apps[0];
  const [email, reviews] = [lead('email-and-sms'), lead('reviews')];
  const kinds = stacks?.data.industries.find((i) => i.industry?.slug === slug)?.themes ?? null;
  const stores = storesRes?.data.items ?? [];
  const { median, overall_median: usual } = data.apps_per_store;
  const answer = [
    `We checked ${formatCount(n)} ${kind} on Shopify, picked by hand.`,
    top
      ? `The most used theme${tied.length > 1 ? 's are' : ' is'} ${joinList(tied.slice(0, 3).map((t) => t.theme.name))}, on ${top.stores}${tied.length > 1 ? ' each' : ''} (${pct(top.share)}).`
      : '',
    `A typical store runs ${median} apps we can detect, against ${usual} across all our stores.`,
    email || reviews
      ? `The most used ${[email && `email app is ${email.app.short_name} (${pct(email.share)} of them)`, reviews && `reviews app is ${reviews.app.short_name} (${pct(reviews.share)})`].filter(Boolean).join(', the most used ')}.`
      : '',
  ];

  return renderDoc({
    origin,
    path: industry.href,
    title: `${Kind}: the themes and apps they run`,
    answer: answer.filter(Boolean).join(' '),
    dates: [`Stores read: ${sampleDates(sample)}`],
    json: `/api/v1/insights?category=${slug}`,
    body: [
      section(
        'Themes',
        table(
          ['Theme', 'Price', 'Stores', 'Share here', 'Share of all our stores'],
          data.themes.items.map((t) => [
            link(t.theme.name, t.theme.href),
            t.price.label ?? PRICE_UNKNOWN,
            t.stores,
            pct(t.share),
            pct(t.overall_share),
          ]),
        ),
        kinds
          ? `Of the ${formatCount(n)} stores, ${kinds.free} run a free theme we follow, ${kinds.paid} a paid one, ${kinds.other_named} another theme that several stores share and ${kinds.one_off} a custom theme or a name of their own. On ${kinds.undetected} we could not tell.`
          : null,
      ),
      section(
        'Apps, by job',
        table(
          [
            'Job',
            'Stores with an app for it',
            'Share here',
            'Share of all our stores',
            'Most used',
          ],
          data.jobs.map((j) => [
            link(j.category.name, j.category.href),
            j.stores,
            pct(j.share),
            pct(j.overall_share),
            joinMd(
              j.apps
                .slice(0, 4)
                .map((a) => mark`${link(a.app.short_name, a.app.href)} (${a.stores})`),
            ),
          ]),
        ),
      ),
      section(
        `Where ${kind} differ from the rest`,
        list(
          jobDifferences(data).map(
            (j) =>
              mark`${link(j.category.name, j.category.href)}: ${pct(j.share)} have an app for it, against ${pct(j.overall_share)} of all our stores`,
          ),
        ),
      ),
      section(
        n > stores.length
          ? `${formatCount(stores.length)} of the ${formatCount(n)} stores, our favorites first`
          : `The ${pluralize(stores.length, 'store')}, our favorites first`,
        table(
          ['Store', 'Address', 'Theme', 'Apps'],
          stores.map((s) => [
            link(s.display_name, s.href),
            s.domain,
            storeThemeTag(s),
            s.app_count,
          ]),
        ),
      ),
      section(
        'Other industries',
        mark`${joinMd(data.industries.filter((i) => i.slug !== slug).map((i) => link(i.name, i.href)))}.`,
      ),
    ],
    counted: [
      `Shares are shares of ${outOf(n, stacks?.data.sample.stores ?? n).replace(/ \(.*/, '')}, the ones that mainly sell this.`,
      sampleNote(stacks?.data.sample.stores ?? n, sample),
      TRACE_NOTE,
    ],
  });
}
