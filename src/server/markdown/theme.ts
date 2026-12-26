/** /themes/<slug>.md: what a theme costs, who runs it, what it has built in and what stores add. */
import { pickedBy, priceText, themeAnswer } from '~/components/themes/copy';
import { formatCount, formatPrice, pluralize } from '~/lib/format';
import { latestVersion } from '~/lib/version';
import {
  THEME_STORE_NOTE,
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
import { andMd, joinMd, linker, list, mark, section, table } from './md';

const WHY: Record<string, string> = {
  'same-vendor': 'same maker',
  'similar-price': 'similar price',
  'shared-apps': 'used with the same apps',
};
/** Rows of a table before the page is the better place to look. */
const STORES = 24;

export async function themeDoc({ api, origin }: Ctx, slug: string): Promise<Built> {
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) return null;
  const res = await orNull(api.getTheme({ slug, stores_limit: 0 }));
  if (!res) return null;
  const { data: detail, meta } = res;
  const { theme } = detail;
  if (theme.slug !== slug) return { redirect: `${theme.href}.md` };
  const [siteMeta, storesRes] = await Promise.all([
    optional(api.getMeta({})),
    optional(api.listStores({ theme: slug, scope: 'all', limit: STORES })),
  ]);

  const link = linker(origin);
  const { usage, price } = theme;
  const store = detail.theme_store;
  const listed = priceText(theme);
  const what = price.is_free
    ? 'a free Shopify theme'
    : price.cents
      ? `a Shopify theme that costs ${formatPrice(price.cents)}, paid once for one store`
      : 'a Shopify theme';
  const seen = latestVersion(detail.versions.map((v) => v.version));
  const stores = storesRes?.data.items ?? [];
  const total = storesRes?.meta.pagination?.total ?? usage.stores;
  const gap = detail.feature_gap;
  const who = pickedBy(theme.industries);

  return renderDoc({
    origin,
    path: theme.href,
    title: `${theme.name} theme: price, stores and apps`,
    answer: mark`${theme.name}${theme.vendor ? ` by ${theme.vendor}` : ''} is ${what}. ${themeAnswer(detail, siteMeta?.data.counts.themes ?? 0)}`,
    dates: [
      countedOn(usage.as_of),
      readOn('Theme Store page', store?.checked_at ?? sourceDate(meta, 'shopify-theme-store')),
    ],
    json: `/api/v1/themes/${theme.slug}`,
    body: [
      section(
        'Facts',
        list([
          `Price: ${listed}`,
          theme.vendor ? `Made by: ${theme.vendor}` : null,
          `Use: on ${outOf(usage.stores, usage.denominator)}`,
          who ? `Who picks it: ${who}` : null,
          theme.reviews
            ? `Theme Store reviews: ${theme.reviews.positive_pct}% positive of ${formatCount(theme.reviews.count)}`
            : null,
          store?.version ? `Newest version on the Theme Store: ${store.version}` : null,
          seen ? `Newest version we saw on a store: ${seen}` : null,
          detail.presets.length > 1
            ? `Styles included: ${detail.presets.map((p) => p.name).join(', ')}`
            : null,
          `Apps on a typical store that runs it: ${detail.apps_per_store.median} (all stores: ${detail.apps_per_store.overall_median})`,
          detail.official_url
            ? mark`Official page: ${link(new URL(detail.official_url).hostname, detail.official_url)}`
            : null,
        ]),
      ),
      section(
        'Who runs it, by industry',
        table(
          ['Industry', 'Stores on it', 'Stores we picked', 'Share', 'Share of all our stores'],
          theme.industries.map((i) => [
            link(i.name, i.href),
            i.stores,
            i.of,
            pct(i.share),
            pct(i.overall_share),
          ]),
        ),
      ),
      section(
        'What stores on it add with apps',
        table(
          ['Job', 'Stores on it with an app for this', 'All our stores', 'Most used on it'],
          detail.app_jobs
            .slice(0, 14)
            .map((j) => [
              link(j.category.name, j.category.href),
              pct(j.share),
              pct(j.overall_share),
              joinMd(j.apps.map((a) => mark`${link(a.app.short_name, a.app.href)} (${a.stores})`)),
            ]),
        ),
      ),
      section(
        'Built in, by its Theme Store page',
        list((store?.features ?? []).map((g) => mark`**${g.group}**: ${g.items.join(', ')}`)),
        gap && gap.only_here.length + gap.only_there.length > 0
          ? mark`Against ${link(gap.theme.name, gap.theme.href)} (${gap.price.label ?? 'price not listed'})${gap.only_here.length ? `, ${theme.name} also lists: ${gap.only_here.join(', ')}` : ''}${gap.only_there.length ? `. ${gap.theme.name} lists, and ${theme.name} does not: ${gap.only_there.join(', ')}` : ''}.`
          : null,
      ),
      section(
        total > stores.length
          ? `${formatCount(stores.length)} of the ${pluralize(total, 'store')} we found on it`
          : 'Stores we found on it',
        table(
          ['Store', 'Address', 'Sells', 'Version', 'Apps'],
          stores.map((s) => [
            link(s.display_name, s.href),
            s.domain,
            s.category?.name ?? '',
            s.theme.version ?? '',
            s.app_count,
          ]),
        ),
      ),
      section(
        'Compare it',
        list([
          ...detail.comparisons.map((c) => link(c.title, c.href)),
          mark`All of them: ${link(`${theme.name} alternatives`, `/alternatives/${theme.slug}`)}`,
          detail.similar.length
            ? mark`Close to it: ${andMd(
                detail.similar.slice(0, 5).map((s) => {
                  const why = s.reasons.map((r) => WHY[r] ?? r).join(', ');
                  return mark`${link(s.theme.name, s.theme.href)} (${[priceText(s.theme), why].filter(Boolean).join(', ')})`;
                }),
              )}`
            : null,
        ]),
      ),
    ],
    counted: [sampleNote(usage.denominator), TRACE_NOTE, store ? THEME_STORE_NOTE : null],
  });
}
