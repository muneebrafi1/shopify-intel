/**
 * Questions people type about a theme, answered from its price, its Theme Store page and the
 * stores we picked. Shown by ui/Questions.astro; one that the data cannot answer is left out.
 */
import type { ThemeDetail } from '~/server/api/v1/types';
import type { Question } from '~/lib/seo';
import { formatCount, formatDate, formatPrice } from '~/lib/format';
import { industryStores, joinList, leanings, priceText } from './copy';
import { NEEDS } from './finder/state';

/** Three features worth naming: the ones people ask for first. */
const telling = (items: readonly string[]): string[] => {
  const wanted = NEEDS.filter((n) => items.includes(n.item)).map((n) => n.phrase);
  const other = items
    .filter((x) => !NEEDS.some((n) => n.item === x) && !/account|sign|blog|note/i.test(x))
    .map((x) => x.toLowerCase());
  return [...wanted, ...other].slice(0, 3);
};

export function themeQuestions(detail: ThemeDetail, stores: readonly string[]): Question[] {
  const { theme, theme_store: store, feature_gap: gap, similar, comparisons } = detail;
  const { name, price } = theme;
  const total = theme.usage.stores;
  const out: Question[] = [];

  if (price.is_free)
    out.push({
      q: `Is ${name} really free?`,
      a: `Yes, ${name} costs nothing${theme.vendor ? ` and is made by ${theme.vendor}` : ''}. You still pay for your Shopify plan and for any app you add: a typical store on ${name} runs ${Math.round(detail.apps_per_store.median)} that we can detect.`,
    });
  else if (price.cents)
    out.push({
      q: `How much does ${name} cost?`,
      a: `${formatPrice(price.cents)}, paid once for one store. That is about ${formatPrice(Math.round(price.cents / 1200) * 100)} a month over the first year, and nothing for the theme after that. Apps come on top.`,
    });

  if (stores.length >= 3)
    out.push({
      q: `Which stores use ${name}?`,
      a: `${joinList(stores.slice(0, 6))}${total > stores.slice(0, 6).length ? ` are among the ${formatCount(total)} we found` : ' run it'}. You can open each one to see its pages and its apps.`,
      href: `${theme.href}/stores`,
      linkLabel: `Stores on ${name}`,
    });

  const [first, second] = leanings(theme.industries);
  if (first)
    out.push({
      q: `What kind of store is ${name} good for?`,
      a: `Going by who picks it, ${industryStores(first)} first: ${first.stores} of the ${first.of} we picked run it${second ? `, followed by ${industryStores(second)} (${second.stores} of ${second.of})` : ''}. Across all ${formatCount(theme.usage.denominator)} stores it is ${formatCount(total)}.`,
      href: `/theme-finder?sells=${first.slug}`,
      linkLabel: `Themes for ${industryStores(first)}`,
    });

  if (gap && (gap.only_here.length || gap.only_there.length)) {
    const pair = comparisons.find((c) =>
      [c.a.slug, c.b.slug].every((s) => s === theme.slug || s === gap.theme.slug),
    );
    const [more, less, items, cost] = price.is_free
      ? [gap.theme.name, name, gap.only_there, gap.price.cents]
      : [name, gap.theme.name, gap.only_here, price.cents];
    out.push({
      q: `Is ${name} better than ${gap.theme.name}?`,
      a: `${more} does more out of the box: it lists ${items.length} built-in features that ${less} does not, such as ${joinList(telling(items))}. ${less} is free${cost ? `, ${more} costs ${formatPrice(cost)}` : ''}. If you do not need those features, the free one is enough to start.`,
      ...(pair ? { href: pair.href, linkLabel: `${name} and ${gap.theme.name} side by side` } : {}),
    });
  }

  const listed = new Set(store?.features.flatMap((g) => g.items) ?? []);
  if (listed.size > 0) {
    const asked = NEEDS.filter((n) => ['sticky-cart', 'quick-view', 'size-chart'].includes(n.slug));
    const yes = asked.filter((n) => listed.has(n.item)).map((n) => n.phrase);
    const no = asked.filter((n) => !listed.has(n.item)).map((n) => n.phrase);
    out.push({
      q: `Does ${name} have ${joinList(asked.map((n) => n.phrase))}?`,
      a: `${
        no.length === 0
          ? 'Yes, all three.'
          : yes.length === 0
            ? 'No, its maker lists none of them, so you would need an app.'
            : `It has ${joinList(yes)}, but not ${joinList(no).replace(' and ', ' or ')}.`
      } That is what its Theme Store page said on ${formatDate(store!.checked_at)}, among ${listed.size} features.`,
      href: '#built-in',
      linkLabel: 'See the full list',
    });
  }

  const alts = similar.slice(0, 3).map((s) => `${s.theme.name} (${priceText(s.theme)})`);
  if (alts.length >= 2 && out.length < 6)
    out.push({
      q: `What are the alternatives to ${name}?`,
      a: `The closest ones by maker, price and the apps their stores run are ${joinList(alts)}.`,
      href: `/alternatives/${theme.slug}`,
      linkLabel: `All ${name} alternatives`,
    });
  return out.slice(0, 6);
}
