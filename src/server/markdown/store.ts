/** /stores/<domain>.md: which theme and apps a store runs, and how its pages are built. */
import { industryWord } from '~/components/stores/industries';
import { stackInput } from '~/components/stores/inputs';
import { themeKind, themeName } from '~/components/stores/query';
import {
  ASKED_FIRST,
  appPrice,
  detectedName,
  joinList,
  jobWords,
  keyApps,
} from '~/components/stores/words';
import { formatCount, formatDate, formatPrice, pluralize, storeDisplayName } from '~/lib/format';
import { PRICE_UNKNOWN } from '~/lib/listing';
import { canonicalStoreDomain } from '~/lib/store-aliases';
import type { StoreDetail } from '~/server/api/v1/types';
import {
  APP_STORE_NOTE,
  TRACE_NOTE,
  optional,
  orNull,
  outOf,
  readOn,
  renderDoc,
  sampleNote,
  type Built,
  type Ctx,
  type Inline,
} from './doc';
import { joinMd, linker, list, mark, section, table, type Link } from './md';

/** "YoungLA runs the Prestige theme, version 9.3.0, and 11 apps we could detect, including …" */
function answerFor(detail: StoreDetail, title: string): string {
  const { store } = detail;
  const kind = themeKind(store);
  const name = themeName(store.theme);
  const version = store.theme.version ? `, version ${store.theme.version}` : '';
  const total = detail.apps.total;
  const key = keyApps(detail.apps.groups, 4).map((k) => `${k.app.short_name} ${k.job.use}`.trim());
  const apps =
    total === 0
      ? ''
      : `${pluralize(total, 'app')} we could detect${key.length ? `${total <= key.length ? ':' : ', including'} ${joinList(key)}` : ''}`;
  if (kind === 'none')
    return total > 0
      ? `${title} (${store.domain}) runs ${apps}. We could not tell which theme it uses.`
      : `We read ${title} (${store.domain}) but could not tell which theme it uses, and found no apps we recognize.`;
  const theme = {
    known: `the ${name} theme${version}`,
    named: `a theme called ${name}${version}`,
    custom: 'a custom theme',
  }[kind];
  return `${title} (${store.domain}) runs ${theme}${apps ? `${version && kind !== 'custom' ? ',' : ''} and ${apps}` : '. We found no apps on it that we recognize'}.`;
}

/** "Header, 3 × Image with text, Footer" */
const inARow = (names: readonly string[]): string[] => {
  const runs: { name: string; n: number }[] = [];
  for (const name of names) {
    const last = runs[runs.length - 1];
    if (last?.name === name) last.n += 1;
    else runs.push({ name, n: 1 });
  }
  return runs.map((r) => (r.n > 1 ? `${r.n} × ${r.name}` : r.name));
};

/** What each captured page shows, top to bottom. Pages without a real capture are left out. */
function pageBlocks(detail: StoreDetail, link: Link): Inline[] {
  return detail.pages.flatMap((page) =>
    (['desktop', 'mobile'] as const).flatMap((device) => {
      const shot = page.screenshots[device];
      if (!shot || shot.is_placeholder || shot.sections.length === 0) return [];
      const where = `${page.page_type.name} page, ${device === 'mobile' ? 'phone' : 'desktop'}`;
      const facts = joinMd([
        shot.captured_at ? `captured ${formatDate(shot.captured_at)}` : null,
        `${formatCount(shot.height)} px tall`,
        page.url ? link(page.url.replace(/^https?:\/\//, ''), page.url) : null,
      ]);
      const sections = inARow(
        [...shot.sections]
          .sort((a, b) => a.order_index - b.order_index)
          .map((s) => (s.app ? `${s.type.name} (${s.app.short_name})` : s.type.name)),
      );
      return [mark`**${where}**: ${facts}. From the top: ${joinMd(sections)}.`];
    }),
  );
}

export async function storeDoc({ api, origin }: Ctx, param: string): Promise<Built> {
  if (param.length < 3 || param.length > 253) return null;
  const alias = canonicalStoreDomain(param);
  if (alias) return { redirect: `/stores/${alias}.md` };
  const res = await orNull(api.getStore({ domain: param }));
  if (!res) return null;
  const detail = res.data;
  const { store } = detail;
  if (store.domain !== param) return { redirect: `${store.href}.md` };

  const link = linker(origin);
  const title = storeDisplayName(store.name, store.domain);
  const category = store.category;
  const stack = stackInput(detail);
  const [insightsRes, appsRes] = await Promise.all([
    optional(api.getInsights(category ? { category: category.slug } : {})),
    stack.slugs.length ? optional(api.listApps(stack)) : null,
  ]);
  const insights = insightsRes?.data ?? null;
  const facts = new Map((appsRes?.data.items ?? []).map((a) => [a.slug, a]));

  // ---- Theme ----
  const kind = themeKind(store);
  const known = store.theme.theme;
  const inSample = insights?.themes.items.find((t) => t.theme.slug === known?.slug) ?? null;
  const kindOfStore = category ? `${industryWord(category)} stores` : 'stores';
  const previous = detail.theme.history.filter((h) => h.replaced_at);
  const theme = list([
    known
      ? mark`Theme: ${link(known.name, known.href)}${known.vendor ? ` by ${known.vendor}` : ''}`
      : mark`Theme: ${kind === 'none' ? 'we could not tell' : kind === 'custom' ? 'custom, not one you can buy' : `${themeName(store.theme)}, not one we keep a page for`}`,
    store.theme.version ? `Version on the store: ${store.theme.version}` : null,
    inSample
      ? `Theme price: ${inSample.price.is_free ? 'free' : inSample.price.cents ? `${formatPrice(inSample.price.cents)}, paid once for one store` : PRICE_UNKNOWN}`
      : null,
    inSample && insights
      ? `Same theme: on ${outOf(inSample.stores, insights.sample.stores, kindOfStore)}`
      : null,
    ...previous.map((h) => `Until ${formatDate(h.replaced_at)}: ${themeName(h)}`),
  ]);

  // ---- Apps ----
  const place = (slug: string | undefined) => {
    const i = ASKED_FIRST.indexOf(slug ?? '');
    return i === -1 ? 99 : i;
  };
  const sample = [...facts.values()][0]?.usage.denominator ?? 0;
  const rows = [...detail.apps.groups]
    .sort((a, b) => place(a.category?.slug) - place(b.category?.slug))
    .flatMap((g) =>
      g.apps.map((a) => {
        const fact = facts.get(a.slug);
        return [
          jobWords(g.category).title,
          link(a.short_name, a.href),
          (fact && appPrice(fact.pricing)) ?? PRICE_UNKNOWN,
          fact ? formatCount(fact.usage.stores) : '',
        ];
      }),
    );
  const unmatched = detail.apps.unresolved.slugs.map(detectedName);

  const shops = detail.similar.slice(0, 8).map((s) => {
    const why = [
      s.same_theme && s.store.theme.theme ? `also on ${s.store.theme.theme.name}` : null,
      s.shared_apps > 0 ? `${pluralize(s.shared_apps, 'app')} in common` : null,
    ].filter(Boolean);
    return mark`${link(s.store.display_name, s.store.href)}${why.length ? `: ${why.join(', ')}` : ''}`;
  });

  return renderDoc({
    origin,
    path: store.href,
    title: `${title}: theme and apps`,
    answer: answerFor(detail, title),
    dates: [readOn('Store', detail.detection.last_seen)],
    json: `/api/v1/stores/${store.domain}`,
    body: [
      section('Theme', theme),
      section(
        'Apps',
        table(
          [
            'Job',
            'App',
            'Listed price',
            `Stores running it${sample ? `, of ${formatCount(sample)}` : ''}`,
          ],
          rows,
        ),
        unmatched.length
          ? `Also detected, without an App Store page we could match: ${joinList(unmatched)}.`
          : null,
        detail.pixels.length
          ? `Tracking tags: ${joinList(detail.pixels.map((p) => p.name))}.`
          : null,
      ),
      section('Its pages, section by section', list(pageBlocks(detail, link))),
      section(
        'The store',
        list([
          mark`Address: ${link(store.domain, store.url)}`,
          category ? mark`Sells: ${link(category.name, category.href)}` : null,
          store.country ? `Country: ${countryName(store.country)}` : null,
          store.currency ? `Currency: ${store.currency}` : null,
          detail.teardown
            ? mark`We took it apart: ${link(detail.teardown.title, detail.teardown.href)}`
            : null,
        ]),
      ),
      section('Stores like it', list(shops)),
    ],
    counted: [TRACE_NOTE, sample ? sampleNote(sample) : null, rows.length ? APP_STORE_NOTE : null],
  });
}

function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}
