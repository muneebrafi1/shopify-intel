/** /apps/<slug>.md: what an app does and costs, which stores run it and what else does the job. */
import { jobFor } from '~/components/apps/jobs';
import { orderedPlans, priceAnswer, priceShort } from '~/components/apps/picks';
import { storeThemeTag } from '~/components/stores/query';
import { formatCount, formatDate, pluralize } from '~/lib/format';
import { PRICE_UNKNOWN, RATING_UNKNOWN, planFeatures } from '~/lib/listing';
import type { AppListItem } from '~/server/api/v1/types';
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
  type Built,
  type Ctx,
} from './doc';
import { joinMd, linker, list, mark, section, table } from './md';

/** "4.6 from 2,900 reviews" */
export const ratingText = (a: Pick<AppListItem, 'rating' | 'reviews'>): string =>
  a.rating ? `${a.rating.toFixed(1)} from ${pluralize(a.reviews ?? 0, 'review')}` : RATING_UNKNOWN;

/** What a plan offers in the listing's own words; the page has the rest. */
const PLAN_LINES = 4;
const STORES = 24;

export async function appDoc({ api, origin }: Ctx, slug: string): Promise<Built> {
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(slug)) return null;
  // The same input as the page, so both read one precomputed answer.
  const res = await orNull(api.getApp({ slug, stores_limit: STORES }));
  if (!res) return null;
  const detail = res.data;
  const { app } = detail;
  if (app.slug !== slug) return { redirect: `${res.meta.canonical ?? app.href}.md` };
  const [usageRes, altRes] = await Promise.all([
    optional(api.getAppUsage({ slug: app.slug })),
    optional(api.getAlternatives({ slug: app.slug, kind: 'app' })),
  ]);

  const link = linker(origin);
  const name = app.short_name;
  const job = app.category ? jobFor(app.category) : null;
  const price = priceAnswer(app.pricing);
  const { usage } = app;
  const answer = [
    `${name} is ${job?.one ?? 'an app'} for Shopify stores${app.developer && !app.developer.toLowerCase().startsWith(name.toLowerCase()) ? `, made by ${app.developer}` : ''}.`,
    price
      ? `Its App Store listing says: ${price.main.charAt(0).toLowerCase()}${price.main.slice(1)}${price.sub ? `, ${price.sub}` : ''}.`
      : 'We could not read a price for it.',
    app.rating
      ? `It is rated ${app.rating.toFixed(1)} from ${pluralize(app.reviews ?? 0, 'App Store review')}.`
      : '',
    usage.stores > 0
      ? `We found it on ${outOf(usage.stores, usage.denominator)}${app.category_rank && job ? `, which ranks it ${app.category_rank === 1 ? 'first' : `number ${app.category_rank}`} among ${job.plural}` : ''}.`
      : `We did not find it on the ${formatCount(usage.denominator)} stores we checked.`,
  ];

  const industries = (usageRes?.data.industries ?? []).filter(
    (i) => i.sample >= 15 && i.stores >= 3,
  );
  const others = (altRes?.data.items ?? []).flatMap((i) =>
    i.app ? [{ app: i.app, compare: i.compare_available ? i.compare_href : null }] : [],
  );

  return renderDoc({
    origin,
    path: app.href,
    title: `${name}: price, rating and the stores that run it`,
    answer: answer.filter(Boolean).join(' '),
    dates: [readOn('App Store listing', app.checked_on), countedOn(usage.as_of)],
    json: `/api/v1/apps/${app.slug}`,
    body: [
      section(
        'Facts',
        list([
          app.name !== name ? `Full name: ${app.name}` : null,
          app.tagline ? `The listing’s own line: ${app.tagline}` : null,
          app.category ? mark`Job: ${link(app.category.name, app.category.href)}` : null,
          `Price: ${price ? [price.main, price.sub].filter(Boolean).join(', ') : PRICE_UNKNOWN}`,
          `Rating: ${ratingText(app)}`,
          app.launched_on ? `On the App Store since: ${formatDate(app.launched_on)}` : null,
          typeof app.built_for_shopify === 'boolean'
            ? `Built for Shopify badge: ${app.built_for_shopify ? 'yes' : 'no'}`
            : null,
          app.pricing.trial_days ? `Free trial: ${app.pricing.trial_days} days` : null,
          app.works_with.length ? `Lists a connection to: ${app.works_with.join(', ')}` : null,
          app.languages.length ? `Languages: ${app.languages.join(', ')}` : null,
          app.app_store_url ? mark`Listing: ${link('Shopify App Store', app.app_store_url)}` : null,
        ]),
      ),
      section(
        'Plans',
        table(
          ['Plan', 'Price', 'Includes'],
          orderedPlans(app.plans).map((p) => {
            const lines = planFeatures(p.features, p);
            return [
              p.name,
              p.price_label,
              `${lines.slice(0, PLAN_LINES).join('; ')}${lines.length > PLAN_LINES ? `; and ${lines.length - PLAN_LINES} more` : ''}`,
            ];
          }),
        ),
      ),
      section(
        'Who runs it, by industry',
        table(
          ['Industry', 'Stores running it', 'Stores we picked', 'Share'],
          industries.map((i) => [
            link(i.industry.name, i.industry.href),
            i.stores,
            i.sample,
            pct(i.share),
          ]),
        ),
      ),
      section(
        detail.stores.total > detail.stores.items.length
          ? `${formatCount(detail.stores.items.length)} of the ${formatCount(detail.stores.total)} stores we found running it`
          : 'Stores we found running it',
        table(
          ['Store', 'Address', 'Theme', 'Apps'],
          detail.stores.items.map((s) => [
            link(s.store.display_name, s.store.href),
            s.store.domain,
            storeThemeTag({ ...s.store, theme: s.theme }) ?? '',
            s.app_count,
          ]),
        ),
      ),
      section(
        'What its stores also run',
        list([
          detail.co_installed.some((c) => c.stores >= 2)
            ? mark`Apps: ${joinMd(
                detail.co_installed
                  .filter((c) => c.stores >= 2)
                  .slice(0, 8)
                  .map((c) => mark`${link(c.app.short_name, c.app.href)} (${pct(c.share)})`),
              )}`
            : null,
          detail.themes.some((t) => t.stores >= 2)
            ? mark`Themes: ${joinMd(
                detail.themes
                  .filter((t) => t.stores >= 2)
                  .slice(0, 8)
                  .map((t) => mark`${link(t.theme.name, t.theme.href)} (${pct(t.share)})`),
              )}`
            : null,
        ]),
      ),
      section(
        `Other apps for the job`,
        table(
          ['App', 'Price', 'Rating', 'Stores running it', 'Side by side'],
          others
            .slice(0, 12)
            .map(({ app: a, compare }) => [
              link(a.short_name, a.href),
              priceShort(a.pricing),
              ratingText(a),
              a.usage.stores,
              compare ? link(`${name} and ${a.short_name}`, compare) : '',
            ]),
        ),
      ),
    ],
    counted: [sampleNote(usage.denominator), TRACE_NOTE, APP_STORE_NOTE],
  });
}
