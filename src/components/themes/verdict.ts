/**
 * Is this theme for you? Reasons to pick it and reasons to look elsewhere, each worked out from
 * what the stores we picked run, what makers list on the Theme Store, and prices. Reasons to look
 * elsewhere name the theme to look at instead. Nothing here is an opinion of ours: every reason
 * carries its count, and one that the data does not show is left out.
 */
import type { Industry, ThemeDetail, ThemeListItem } from '~/server/api/v1/types';
import { formatCount, formatPrice } from '~/lib/format';
import { NEEDS, finderHref } from './finder/state';
import { industryStores, joinList, leanings, priceText, run, timesUsual } from './copy';

export interface Reason {
  title: string;
  text: string;
  href?: string;
  linkLabel?: string;
}
export interface Verdict {
  pick: Reason[];
  skip: Reason[];
}

const MAX = 4;
const features = (t: ThemeListItem | undefined) => t?.evidence?.features ?? [];
/** "a jewelry", "an activewear", from "jewelry stores". */
const line = (i: { slug: string; name: string }) => {
  const word = industryStores(i).replace(/ stores$/, '');
  return `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`;
};

export function themeVerdict(
  detail: ThemeDetail,
  all: readonly ThemeListItem[],
  industries: readonly Industry[],
): Verdict {
  const { theme, feature_gap: gap } = detail;
  const { name } = theme;
  const me = all.find((t) => t.slug === theme.slug);
  const mine = features(me);
  const cents = theme.price.cents;
  const free = theme.price.is_free === true;
  const others = all.filter((t) => t.slug !== theme.slug);
  const pick: Reason[] = [];
  const skip: Reason[] = [];

  // ---- Pick it -------------------------------------------------------------------------------
  const lean = leanings(theme.industries).slice(0, 2);
  if (lean[0]) {
    const [first, second] = lean;
    const times = timesUsual(first.share, first.overall_share);
    pick.push({
      title: `You run ${lean.map(line).join(' or ')} store`,
      text: `${first.stores} of ${first.of} ${industryStores(first)} we picked run it${times ? `, ${times}` : ''}${second ? `, and so do ${second.stores} of ${second.of} ${industryStores(second)}` : ''}.`,
    });
  }
  if (free) {
    pick.push({
      title: 'You want to start without paying for a theme',
      text: `${name} costs nothing, and ${formatCount(theme.usage.stores)} of the ${formatCount(theme.usage.denominator)} stores we picked run it.`,
    });
  } else if (gap) {
    const wanted = NEEDS.filter((n) => gap.only_here.includes(n.item)).slice(0, 3);
    if (wanted.length > 0)
      pick.push({
        title: `You want ${joinList(wanted.map((n) => n.phrase))} without an app`,
        text: `${name} lists ${wanted.length === 1 ? 'it' : 'them'} as built in. ${gap.theme.name}, the most used free theme, does not.`,
      });
  }
  const byFeatures = [...all].sort((a, b) => features(b).length - features(a).length);
  const place = byFeatures.findIndex((t) => t.slug === theme.slug);
  if (mine.length > 0 && place >= 0 && place < 4)
    pick.push({
      title: 'You want as much as possible built in',
      text: `Its maker lists ${mine.length} features${place === 0 ? `, the most of the ${all.length} themes we cover` : `, among the most of the ${all.length} themes we cover`}.`,
    });
  const r = theme.reviews;
  if (r && r.positive_pct >= 90 && r.count >= 50)
    pick.push({
      title: 'You go by what other buyers say',
      text: `${r.positive_pct}% of its ${formatCount(r.count)} Theme Store reviews are positive.`,
    });
  if (!free && cents) {
    const paid = all.filter((t) => t.price.cents);
    const cheaper = paid.filter((t) => t.price.cents! < cents).length;
    if (cheaper <= paid.length * 0.25)
      pick.push({
        title: 'You want a paid theme that costs less',
        text: `At ${formatPrice(cents)} it is ${cheaper === 0 ? 'the cheapest' : 'one of the cheapest'} of the ${paid.length} paid themes we cover.`,
      });
  }
  if (theme.usage.stores >= 20 && pick.length < 3 && !free)
    pick.push({
      title: 'You want to see it proven first',
      text: `${theme.usage.stores} of the stores we picked run it, so there is a lot to look at before you buy.`,
      href: `${theme.href}/stores`,
      linkLabel: 'See them all',
    });

  // ---- Look elsewhere --------------------------------------------------------------------------
  const top = (test: (t: ThemeListItem) => boolean) =>
    [...others].filter(test).sort((a, b) => b.usage.stores - a.usage.stores)[0];
  if (!free) {
    const freeOne = top((t) => t.price.is_free === true);
    if (freeOne)
      skip.push({
        title: 'You would rather not pay for a theme',
        text: `${freeOne.name} is free and ${freeOne.usage.stores} of the stores we picked run it. It lists ${features(freeOne).length} features, ${name} ${mine.length}.`,
        href: freeOne.href,
        linkLabel: `Look at ${freeOne.name}`,
      });
  }
  if (r && r.positive_pct < 60) {
    const liked = [...others]
      .filter((t) => (t.reviews?.count ?? 0) >= 200)
      .sort((a, b) => b.reviews!.positive_pct - a.reviews!.positive_pct)[0];
    skip.push({
      title: 'You go by what other buyers say',
      text: `Only ${r.positive_pct}% of its ${formatCount(r.count)} Theme Store reviews are positive.${liked ? ` ${liked.name} (${priceText(liked)}) has ${liked.reviews!.positive_pct}% of ${formatCount(liked.reviews!.count)}.` : ''}`,
      ...(liked ? { href: liked.href, linkLabel: `Look at ${liked.name}` } : {}),
    });
  }
  if (cents !== null && mine.length > 0) {
    const better = [...others]
      .filter(
        (t) =>
          t.price.cents !== null &&
          t.price.cents <= Math.max(cents, 0) &&
          features(t).length >= mine.length + 5 &&
          (t.reviews?.positive_pct ?? 0) >= Math.min(90, r?.positive_pct ?? 0),
      )
      .sort((a, b) => features(b).length - features(a).length)[0];
    if (better)
      skip.push({
        title: `You want more built in for ${free ? 'nothing' : better.price.cents! < cents ? 'less money' : 'the same money'}`,
        text: `${better.name} lists ${features(better).length} features${free ? ' and is free too' : ` at ${priceText(better)}`}. ${name} lists ${mine.length}.`,
        href: better.href,
        linkLabel: `Look at ${better.name}`,
      });
    else if (free) {
      const rich = top((t) => features(t).length >= mine.length + 5 && t.price.is_free === false);
      if (rich)
        skip.push({
          title: 'You need more than the basics built in',
          text: `${rich.name} (${priceText(rich)}) lists ${features(rich).length} features, ${name} ${mine.length}.`,
          href: rich.href,
          linkLabel: `Look at ${rich.name}`,
        });
    }
  }
  if (mine.length > 0) {
    const lacks = NEEDS.filter((n) => !mine.includes(n.item))
      .map((n) => ({ n, has: others.filter((t) => features(t).includes(n.item)) }))
      .filter((x) => x.has.length >= 2)
      .sort((a, b) => b.has.length - a.has.length)
      .slice(0, 2);
    const both = top((t) => lacks.every((x) => features(t).includes(x.n.item)));
    if (lacks.length > 0)
      skip.push({
        title: `You need ${joinList(lacks.map((x) => x.n.phrase)).replace(' and ', ' or ')} built in`,
        text: `${name} does not list ${lacks.length === 1 ? 'it' : 'them'}.${both ? ` ${both.name} (${priceText(both)}) does.` : ' Other themes do.'}`,
        href: finderHref({ needs: lacks.map((x) => x.n.slug), screens: 'desktop' }),
        linkLabel: 'See the themes that do',
      });
  }
  const share = theme.usage.stores / Math.max(1, theme.usage.denominator);
  const rare = industries
    .map((i) => ({
      i,
      n: theme.industries.find((x) => x.slug === i.slug)?.stores ?? 0,
      usual: share * i.stores,
    }))
    .filter((x) => x.usual >= 2 && x.n <= x.usual * 0.5)
    .sort((a, b) => b.usual - b.n - (a.usual - a.n))[0];
  if (rare) {
    const leader = [...others]
      .map((t) => ({ t, n: t.industries.find((x) => x.slug === rare.i.slug)?.stores ?? 0 }))
      .sort((a, b) => b.n - a.n)[0];
    skip.push({
      title: `You run ${line(rare.i)} store`,
      text: `${rare.n === 0 ? 'None' : `Only ${rare.n}`} of the ${rare.i.stores} ${industryStores(rare.i)} we picked ${run(rare.n)} it.${leader && leader.n >= 3 ? ` ${leader.t.name} leads there, with ${leader.n}.` : ''}`,
      href: finderHref({ sells: rare.i.slug, needs: [], screens: 'desktop' }),
      linkLabel: `Themes for ${industryStores(rare.i)}`,
    });
  }
  return { pick: pick.slice(0, MAX), skip: skip.slice(0, MAX) };
}
