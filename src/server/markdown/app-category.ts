/** /apps/categories/<slug>.md: which apps stores choose for one job, and what to check first. */
import { jobFor, sentenceCase } from '~/components/apps/jobs';
import { pickAnswers, priceShort, type PickKey } from '~/components/apps/picks';
import { formatCount } from '~/lib/format';
import { MOVED_APP_CATEGORIES } from '~/lib/seo';
import {
  APP_STORE_NOTE,
  TRACE_NOTE,
  countedOn,
  optional,
  orNull,
  outOf,
  pct,
  readOn,
  renderDoc,
  sampleNote,
  sourceDate,
  type Built,
  type Ctx,
} from './doc';
import { ratingText } from './app';
import { joinMd, linker, list, mark, section, table } from './md';

/** A pick the page adds later is left out here until it has a name. */
const PICKS: Partial<Record<PickKey, string>> = {
  used: 'Most used',
  rated: 'Best rated',
  free: 'Most used with a free plan',
  cheapest: 'Cheapest paid plan',
  newer: 'A newer app stores already run',
};
const SHOWN = 25;

export async function appCategoryDoc({ api, origin }: Ctx, slug: string): Promise<Built> {
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(slug)) return null;
  const moved = MOVED_APP_CATEGORIES[slug];
  if (moved) return { redirect: `/apps/categories/${moved}.md` };
  const res = await orNull(api.getAppCategory({ slug }));
  if (!res) return null;
  const detail = res.data;
  const [listRes, pairs] = await Promise.all([
    api.listApps({ category: slug, sort: 'usage', limit: 100 }),
    optional(api.listComparisons({ kind: 'app', limit: 200 })),
  ]);

  const link = linker(origin);
  const { category, stores, denominator } = detail;
  const job = jobFor(category);
  const plural = sentenceCase(job.plural);
  const apps = listRes.data.items;
  const seen = apps.filter((a) => a.usage.stores > 0);
  const [first, second] = seen;
  const names = new Set(apps.map((a) => a.slug));
  const compared = (pairs?.data.items ?? []).filter(
    (c) => names.has(c.a.slug) && names.has(c.b.slug),
  );
  const answer = [
    first && stores > 0
      ? `${first.short_name} is the most used: ${pct(first.usage.stores / stores)} of the ${formatCount(stores)} stores we found with one of these apps run it${second ? `, ahead of ${second.short_name} with ${pct(second.usage.stores / stores)}` : ''}.`
      : `We found none of these on the ${formatCount(denominator)} stores we checked.`,
    job.does.replace(/^They /, `${plural} `),
  ];

  return renderDoc({
    origin,
    path: category.href,
    title: stores > 0 ? `${plural}: what ${formatCount(stores)} stores chose` : plural,
    answer: answer.filter(Boolean).join(' '),
    dates: [
      countedOn(detail.as_of),
      readOn('App Store listings', sourceDate(listRes.meta, 'shopify-app-store')),
    ],
    json: `/api/v1/app-categories/${slug}`,
    body: [
      section(
        'The short list',
        list([
          ...pickAnswers(apps).map(
            (p) =>
              PICKS[p.key] &&
              mark`${PICKS[p.key]}: ${link(p.app.short_name, p.app.href)} (${priceShort(p.app.pricing)}, ${ratingText(p.app)}, on ${p.app.usage.stores} stores)`,
          ),
          `Stores with an app for this job: ${outOf(stores, denominator)}. ${formatCount(detail.several)} of them run two or more.`,
        ]),
      ),
      section(
        seen.length > SHOWN ? `The ${SHOWN} most used` : 'The apps, by use',
        table(
          ['App', 'Stores running it', 'Share of stores with one', 'Price', 'App Store rating'],
          seen
            .slice(0, SHOWN)
            .map((a) => [
              link(a.short_name, a.href),
              a.usage.stores,
              pct(stores > 0 ? a.usage.stores / stores : 0),
              priceShort(a.pricing),
              ratingText(a),
            ]),
        ),
      ),
      section(
        'What to check before you choose',
        list(job.checks.map((c) => mark`**${c.title}.** ${c.text}`)),
      ),
      section(
        'The choice by industry',
        table(
          ['Industry', 'Stores with one', 'Stores we picked', 'Most used, share of those with one'],
          detail.industries
            .filter((i) => i.sample >= 15 && i.stores >= 5)
            .map((i) => [
              link(i.industry.name, i.industry.href),
              i.stores,
              i.sample,
              joinMd(
                i.apps
                  .slice(0, 3)
                  .map((a) => mark`${link(a.app.short_name, a.app.href)} (${pct(a.share)})`),
              ),
            ]),
        ),
      ),
      section('Side by side', list(compared.slice(0, 10).map((c) => link(c.title, c.href)))),
    ],
    counted: [sampleNote(denominator), TRACE_NOTE, APP_STORE_NOTE],
  });
}
