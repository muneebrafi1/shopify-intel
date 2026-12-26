/**
 * What people ask about two apps or two themes, answered from the verdict and the counts on the
 * page. A question without a clear answer in our data is left out. Tested in
 * tests/unit/compare-verdict.test.ts.
 */
import { priceKnown } from '~/components/apps/picks';
import type { Question } from '~/lib/seo';
import type { Alternatives, ComparisonDetail, ThemeListItem } from '~/server/api/v1/types';
import { formatCount, formatPrice, pluralize } from '~/lib/format';
import { bestFree, runTogether, type LookingFor, type Option } from './alternatives';
import { listModel } from './pair-line';
import {
  MIN_REVIEWS,
  appFactSet,
  appPriceLine,
  freePlanCovers,
  industryRows,
  leadsEverywhere,
  leanings,
  themeFactSet,
  type Reason,
  type Side,
  type Verdict,
} from './verdict';
import { industryWord, joinAnd, lowerFirst, sharePct } from './words';

const n = formatCount;
/** "the better rating and more room on the free plan"; who picks it only when nothing else speaks. */
const wants = (reasons: readonly Reason[], max = 2) => {
  const facts = reasons.filter((r) => r.key !== 'industry');
  return joinAnd(
    (facts.length ? facts : reasons)
      .slice(0, max)
      .map((r) => (r.key === 'use' ? 'the more common choice' : r.want)),
  );
};

export function pairQuestions(cmp: ComparisonDetail, v: Verdict): Question[] {
  return cmp.apps ? appPair(cmp, v) : themePair(cmp, v);
}

function better(a: string, b: string, v: Verdict): Question {
  const answer =
    v.shape === 'jobs'
      ? `They are made for different jobs, so neither replaces the other. ${v.answer.split(/(?<=[a-z]\.)\s/)[1] ?? ''}`.trim()
      : v.shape === 'together'
        ? `${v.answer} If you want only one, pick ${v.a.length ? `${a} for ${wants(v.a)}` : `${b} for ${wants(v.b)}`}.`
        : v.a.length && v.b.length
          ? `Neither wins on everything. Pick ${a} if you want ${wants(v.a)}. Pick ${b} if you want ${wants(v.b)}.`
          : v.a.length
            ? `On what we can compare, yes. ${a} is the one for ${wants(v.a)}, and we found no number that puts ${b} ahead.`
            : v.b.length
              ? `On what we can compare, no. ${b} is the one for ${wants(v.b)}, and we found no number that puts ${a} ahead.`
              : v.answer;
  return { q: `Is ${a} better than ${b}?`, a: answer };
}

function use(
  cmp: ComparisonDetail,
  a: string,
  b: string,
  stores: Record<Side, number>,
): Question[] {
  const total = cmp.curated.stores;
  if (stores.a + stores.b < 20) return [];
  const rows = { a: industryRows(cmp, 'a'), b: industryRows(cmp, 'b') };
  const top: Side = stores.a >= stores.b ? 'a' : 'b';
  const name = { a, b };
  const other: Side = top === 'a' ? 'b' : 'a';
  const lean = leanings(rows[other], cmp.curated[other], cmp.curated[top], 4).slice(0, 2);
  const tail = leadsEverywhere(rows[top])
    ? ` It leads in every line of business we count.`
    : lean.length
      ? ` ${name[other]} is ahead among ${joinAnd(lean.map((r) => `${industryWord(r.slug, r.name)} stores`))}.`
      : '';
  return [
    {
      q: `Which is used more, ${a} or ${b}?`,
      a:
        stores.a === stores.b
          ? `Neither: we found each on ${n(stores.a)} of the ${n(total)} Shopify stores we picked by hand.`
          : `${name[top]}. We found it on ${n(stores[top])} of the ${n(total)} Shopify stores we picked by hand (${sharePct(stores[top] / total)}), and ${name[other]} on ${n(stores[other])} (${sharePct(stores[other] / total)}).${tail}`,
    },
  ];
}

function appPair(cmp: ComparisonDetail, v: Verdict): Question[] {
  const [x, y] = [appFactSet(cmp, 'a'), appFactSet(cmp, 'b')];
  const out: Question[] = [better(x.name, y.name, v)];

  if (x.model !== 'unknown' && y.model !== 'unknown') {
    const [px, py] = [x.fromCents, y.fromCents];
    const covers = (['a', 'b'] as const).map((s) => freePlanCovers(cmp, s));
    const verdict =
      px && py
        ? px === py
          ? `Both start at ${formatPrice(px)} a month.`
          : `${px < py ? x.name : y.name} has the lower paid price: ${formatPrice(Math.min(px, py))} a month against ${formatPrice(Math.max(px, py))}.`
        : `${x.name}: ${lowerFirst(appPriceLine(x))}. ${y.name}: ${lowerFirst(appPriceLine(y))}.`;
    const plans =
      covers[0] && covers[1]
        ? ` The free plan of ${x.name} covers “${covers[0]}”, that of ${y.name} “${covers[1]}”.`
        : px && py && x.model !== y.model
          ? ` ${x.name}: ${lowerFirst(appPriceLine(x))}. ${y.name}: ${lowerFirst(appPriceLine(y))}.`
          : '';
    out.push({
      q: `Which is cheaper, ${x.name} or ${y.name}?`,
      a: `${verdict}${plans}`,
    });
  }
  if (
    x.rating !== null &&
    y.rating !== null &&
    (x.reviews ?? 0) >= MIN_REVIEWS &&
    (y.reviews ?? 0) >= MIN_REVIEWS
  ) {
    const [hi, lo] = x.rating >= y.rating ? [x, y] : [y, x];
    out.push({
      q: `Which has better reviews, ${x.name} or ${y.name}?`,
      a:
        x.rating === y.rating
          ? `They are level at ${x.rating.toFixed(1)} on the App Store. ${x.name} has ${n(x.reviews!)} reviews and ${y.name} ${n(y.reviews!)}.`
          : `${hi.name}, with ${hi.rating!.toFixed(1)} from ${n(hi.reviews!)} App Store reviews. ${lo.name} has ${lo.rating!.toFixed(1)} from ${n(lo.reviews!)}.`,
    });
  }
  out.push(...use(cmp, x.name, y.name, { a: x.stores, b: y.stores }));
  const shared = cmp.shared_stores;
  const small = x.stores <= y.stores ? x : y;
  if (small.stores >= 10)
    out.push({
      q: `Can you use ${x.name} and ${y.name} together?`,
      a:
        shared.total === 1
          ? `One store we checked does: ${shared.items[0]?.display_name ?? 'it'} runs both. The other ${n(small.stores - 1)} we found on ${small.name} do not.`
          : shared.total > 0
            ? `Yes, some stores do: ${n(shared.total)} of the ${n(small.stores)} we found on ${small.name} run both${shared.items.length >= 2 ? `, for example ${joinAnd(shared.items.slice(0, 2).map((s) => s.display_name))}` : ''}.`
            : `We found no store that does. Every one of the ${n(x.stores + y.stores)} stores we checked with either runs only one of them.`,
    });
  return out.slice(0, 5);
}

function themePair(cmp: ComparisonDetail, v: Verdict): Question[] {
  const [x, y] = [themeFactSet(cmp, 'a'), themeFactSet(cmp, 'b')];
  const out: Question[] = [];
  const free =
    x.priceCents === 0 && y.priceCents ? x : y.priceCents === 0 && x.priceCents ? y : null;
  const paid = free === x ? y : x;
  if (free && paid.priceCents) {
    const side: Side = paid === x ? 'a' : 'b';
    out.push({
      q: `Is ${paid.name} worth ${formatPrice(paid.priceCents)} over ${free.name}?`,
      a: `Pay for ${paid.name} if you want ${wants(v[side].filter((r) => r.key !== 'price')) || 'something our numbers do not show'}. Stay with ${free.name} if you want to pay nothing${paid.onlyHere.length ? ` and can live without the ${pluralize(paid.onlyHere.length, 'feature')} only ${paid.name} lists` : ''}.`,
    });
  } else out.push(better(x.name, y.name, v));
  if (x.priceCents !== null && y.priceCents !== null && !free)
    out.push({
      q: `What do ${x.name} and ${y.name} cost?`,
      a:
        x.priceCents === y.priceCents
          ? x.priceCents === 0
            ? 'Both are free on the Shopify Theme Store.'
            : `Both cost ${formatPrice(x.priceCents)}, paid once per store.`
          : `${x.name} costs ${formatPrice(x.priceCents)} and ${y.name} ${formatPrice(y.priceCents)}, each paid once per store.`,
    });
  if (x.positivePct !== null && y.positivePct !== null) {
    const [hi, lo] = x.positivePct >= y.positivePct ? [x, y] : [y, x];
    out.push({
      q: `Which theme has better reviews, ${x.name} or ${y.name}?`,
      a:
        x.positivePct === y.positivePct
          ? `Neither: ${x.positivePct}% of the Theme Store reviews are positive for both.`
          : `${hi.name}: ${hi.positivePct}% of its ${n(hi.reviews ?? 0)} Theme Store reviews are positive, against ${lo.positivePct}% of ${n(lo.reviews ?? 0)} for ${lo.name}.`,
    });
  }
  out.push(...use(cmp, x.name, y.name, { a: x.stores, b: y.stores }));
  const [ga, gb] = [x.onlyHere, y.onlyHere];
  if (ga.length + gb.length > 0) {
    const [more, less] = ga.length >= gb.length ? [x, y] : [y, x];
    out.push({
      q: `What does ${more.name} have that ${less.name} does not?`,
      a: `Its Theme Store page lists ${pluralize(more.onlyHere.length, 'feature')} that ${less.name} leaves out${more.onlyHere.length > 3 ? `, among them ${joinAnd(more.onlyHere.slice(0, 3).map(lowerFirst))}` : `: ${joinAnd(more.onlyHere.map(lowerFirst))}`}.${less.onlyHere.length ? ` The other way round it is ${n(less.onlyHere.length)}.` : ''}`,
    });
  }
  return out.slice(0, 5);
}

/** The best other app for the job in an industry: "beauty", "Yotpo Reviews", 32 of 89 stores. */
export interface Instead {
  industry: { slug: string; name: string; href: string };
  sample: number;
  name: string;
  href: string;
  icon: string | null;
  stores: number;
}

export function alternativeQuestions(
  alt: Alternatives,
  opts: readonly Option[],
  looking: readonly LookingFor[],
  instead: readonly Instead[],
  /** The most used free theme, for a paid one without a free neighbor. */
  freeTheme: ThemeListItem | null = null,
): Question[] {
  if (opts.length === 0) return [];
  const name = alt.app ? alt.app.short_name : alt.theme!.name;
  const own = alt.app?.usage.stores ?? alt.theme!.usage.stores;
  const out: Question[] = [];
  const by = (key: LookingFor['key']) => looking.find((l) => l.key === key)?.picks[0];
  const reasons = looking.slice(0, 3).map((l) => {
    const [pick] = l.picks;
    return `${l.title.charAt(0).toUpperCase()}${l.title.slice(1)}, look at ${pick!.option.name} (${pick!.fact}).`;
  });
  if (reasons.length > 1)
    out.push({
      q: `What is the best alternative to ${name}?`,
      a: `It depends on why you are looking. ${reasons.join(' ')}`,
    });
  else if (looking[0]) {
    const [{ option, fact }] = looking[0].picks as [LookingFor['picks'][number]];
    out.push({
      q: `What is the best alternative to ${name}?`,
      a:
        looking[0].key === 'use'
          ? `Of the others, stores run ${option.name} most: we found it ${fact}. ${alt.app && alt.app.rating === null && !priceKnown(alt.app.pricing) ? `We hold no price or rating for ${name} to weigh it against.` : 'On price and rating, nothing we counted puts another one ahead.'}`
          : reasons[0]!,
    });
  }

  const o = bestFree(alt, opts);
  if (o?.app)
    out.push({
      q: `What is the best free alternative to ${name}?`,
      a: `${o.name}. ${appPriceLine({ model: listModel(o.app), fromCents: o.app.pricing.from_cents })}. It is rated ${o.app.rating!.toFixed(1)} from ${n(o.app.reviews ?? 0)} App Store reviews, and we found it on ${pluralize(o.stores, 'store')}.`,
      href: o.href,
      linkLabel: `${o.name} in detail`,
    });
  const gratis = o?.theme ?? (alt.theme?.price.cents ? freeTheme : null);
  if (gratis)
    out.push({
      q: `Is there a free alternative to ${name}?`,
      a: `${gratis.name} is free${gratis.vendor ? ` and made by ${gratis.vendor}` : ''}. We found it on ${n(gratis.usage.stores)} of the ${n(gratis.usage.denominator)} stores we checked.`,
      href: gratis.href,
      linkLabel: `${gratis.name} in detail`,
    });
  const maker = by('maker');
  if (alt.theme && maker)
    out.push({
      q: `Which themes are by the same maker as ${name}?`,
      a: `${alt.theme.vendor} also makes ${joinAnd(looking.find((l) => l.key === 'maker')!.picks.map((p) => `${p.option.name} (${p.fact})`))}.`,
    });
  const similar = opts.filter((x) => x.close).slice(0, 3);
  if (alt.theme && similar.length > 1)
    out.push({
      q: `Which themes are most like ${name}?`,
      a: `${joinAnd(similar.map((x) => x.name))}. ${similar[0]!.close!.replace(/^Close/, `${similar[0]!.name} is close`)}`,
    });
  const price = by('price');
  if (alt.app && price && price.option.slug !== o?.slug)
    out.push({
      q: `Is there a cheaper app than ${name}?`,
      a: `Yes. ${price.option.name}: ${price.fact}. ${name} starts at ${formatPrice(alt.app.pricing.from_cents!)} a month. Check what each plan includes at your number of orders before you move.`,
    });
  const lead = [...instead].sort((p, q) => q.stores / q.sample - p.stores / p.sample)[0];
  if (lead && lead.stores >= 8)
    out.push({
      q: `Besides ${name}, what do ${industryWord(lead.industry.slug, lead.industry.name)} stores use?`,
      a: `Most often ${lead.name}. We found it on ${n(lead.stores)} of the ${n(lead.sample)} ${industryWord(lead.industry.slug, lead.industry.name)} stores we checked.`,
    });
  const both = opts
    .filter((o) => runTogether(o, own))
    .sort((p, q) => q.sharedStores - p.sharedStores)[0];
  if (both && alt.app)
    out.push({
      q: `Do I have to choose between ${name} and ${both.name}?`,
      a: `Not always. ${n(both.sharedStores)} stores we checked run both, out of ${n(Math.min(both.stores, own))} on ${both.stores <= own ? both.name : name}.`,
      ...(both.compareHref
        ? { href: both.compareHref, linkLabel: `${name} and ${both.name} compared` }
        : {}),
    });
  return out.slice(0, 5);
}
