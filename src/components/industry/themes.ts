/**
 * What /themes/for/<industry> says, worked out from listThemes({ category }), getInsights and
 * listIndustryStacks. Pure functions, tested in tests/unit/industry-pages.test.ts. The copy reacts
 * to the numbers: a clear lead, a narrow one, a tie and a thin sample each read differently.
 */
import { inWords } from '~/components/stores/words';
import { PATTERN, joinList, priceText, timesUsual } from '~/components/themes/copy';
import { formatCount, formatPrice, pluralize } from '~/lib/format';
import type { Question } from '~/lib/seo';
import type { ComparisonLink, IndustryStack, ThemeListItem } from '~/server/api/v1/types';
import { NEEDS, OTHER_THEMES, feature, type Need } from './trades';
import { aTradeStore, pct, tradeStores, upper } from './words';

export interface TradeTheme {
  theme: ThemeListItem;
  stores: number;
  /** 0..1 of the industry's stores, and of every hand-picked store. */
  share: number;
  usual: number;
  has: Need[];
  lacks: Need[];
}

/** The themes this industry runs, most used first, each held against the trade's checklist. */
export function tradeThemes(themes: readonly ThemeListItem[], slug: string): TradeTheme[] {
  const needs = NEEDS[slug] ?? [];
  return themes
    .flatMap((theme): TradeTheme[] => {
      const e = theme.evidence;
      if (!e || e.stores === 0) return [];
      const has = needs.filter((n) => e.features.includes(n.item));
      return [
        {
          theme,
          stores: e.stores,
          share: e.share,
          usual: e.overall_share,
          has,
          lacks: needs.filter((n) => !has.includes(n)),
        },
      ];
    })
    .sort(
      (a, b) =>
        b.stores - a.stores ||
        b.theme.usage.stores - a.theme.usage.stores ||
        a.theme.name.localeCompare(b.theme.name),
    );
}

const phrases = (list: readonly Need[]) => list.map((n) => feature(n.item).phrase);
const names = (list: readonly TradeTheme[]) => joinList(list.map((t) => t.theme.name));
const either = (xs: readonly string[]) =>
  xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`;

// ---- Picks ------------------------------------------------------------------------------------
export interface TradePick {
  key: 'most' | 'free' | 'paid' | 'fit' | 'lean' | 'next';
  role: string;
  item: TradeTheme;
  reasons: string[];
}

/** Up to three different themes: the most used, the other side of the price line, and one more. */
export function tradePicks(rows: readonly TradeTheme[], stores: string): TradePick[] {
  const [most] = rows;
  if (!most) return [];
  const level = rows.some((r) => r !== most && r.stores === most.stores);
  const place = (r: TradeTheme, alone: string) =>
    level && r.stores === most.stores ? 'Joint first' : alone;
  const picked: Omit<TradePick, 'reasons'>[] = [
    {
      key: 'most',
      role: `${place(most, 'Used most')}${most.theme.price.is_free ? ', and free' : ''}`,
      item: most,
    },
  ];
  const left = () => rows.filter((r) => !picked.some((p) => p.item === r));
  // Level on use: the one with more of the checklist.
  const [other, runnerUp] = left()
    .filter((r) => r.theme.price.is_free === !most.theme.price.is_free)
    .sort((a, b) => b.stores - a.stores || b.has.length - a.has.length);
  const alone = other?.stores !== runnerUp?.stores;
  if (other)
    picked.push(
      most.theme.price.is_free
        ? {
            key: 'paid',
            role: place(other, alone ? 'Most used paid theme' : 'Joint most used paid theme'),
            item: other,
          }
        : {
            key: 'free',
            role: place(other, alone ? 'Most used free theme' : 'Joint most used free theme'),
            item: other,
          },
    );
  // The third has to earn its place: more of the checklist than any other theme here, or a clear
  // favorite of this trade.
  const rest = left().filter((r) => r.stores >= 2);
  const best = Math.max(...picked.map((p) => p.item.has.length));
  const [fit] = left().sort((a, b) => b.has.length - a.has.length || b.stores - a.stores);
  const lean = rest.find((r) => r.stores >= PATTERN && r.usual > 0 && r.share / r.usual >= 1.5);
  if (fit && fit.has.length > best)
    picked.push({
      key: 'fit',
      role: fit.lacks.length ? 'Has the most of the checklist' : 'Has the whole checklist',
      item: fit,
    });
  else if (lean) picked.push({ key: 'lean', role: 'More common here than elsewhere', item: lean });
  else if (rest[0]) picked.push({ key: 'next', role: 'Next most used', item: rest[0] });
  return picked.map((p) => ({ ...p, reasons: reasons(p.item, stores) }));
}

function reasons(t: TradeTheme, stores: string): string[] {
  const e = t.theme.evidence!;
  const out: string[] = [];
  const times = t.stores >= PATTERN ? timesUsual(t.share, t.usual) : null;
  out.push(
    t.stores === 1
      ? `We saw it on one of the ${e.of} ${stores}, so take it as an example.`
      : `${t.stores} of ${e.of} ${stores} run it${times ? `, ${times}` : ''}.`,
  );
  const r = t.theme.reviews;
  if (r && r.count >= 20)
    out.push(`${r.positive_pct}% of its ${formatCount(r.count)} Theme Store reviews are positive.`);
  const all = t.has.length + t.lacks.length;
  if (all > 0 && e.features.length > 0)
    out.push(
      t.lacks.length === 0
        ? `It lists all ${inWords(all)} features on the checklist below.`
        : t.has.length === 0
          ? 'It lists none of the features on the checklist below.'
          : `It lists ${inWords(t.has.length)} of the ${inWords(all)} features on the checklist below${t.lacks.length <= 2 ? `, not ${either(phrases(t.lacks))}` : ''}.`,
    );
  return out;
}

// ---- The answer -------------------------------------------------------------------------------
/** The first two sentences of the page. */
export function tradeAnswer(rows: readonly TradeTheme[], of: number, stores: string): string {
  const [top, second] = rows;
  if (!top) return `None of the ${of} ${stores} we checked runs a theme we have a profile for.`;
  const tied = rows.filter((r) => r.stores === top.stores);
  const checked = `the ${of} ${stores} we checked`;
  const times = timesUsual(top.share, top.usual);
  let first: string;
  if (top.stores < PATTERN)
    first = `No theme stands out: the most we saw ${names(tied.slice(0, 1))} was on ${inWords(top.stores)} of ${checked}.`;
  else if (tied.length > 2)
    first = `No theme leads here: ${names(tied)} are each on ${top.stores} of ${checked}.`;
  else if (tied.length === 2)
    first = `${names(tied)} are level at the top, each on ${top.stores} of ${checked}.`;
  else if (!second || (top.stores >= 1.5 * second.stores && top.stores - second.stores >= 2)) {
    const clear =
      (times && top.share > top.usual) ||
      (top.share >= 0.08 && top.stores >= 2 * (second?.stores ?? 0));
    first = `${top.theme.name} ${clear ? 'is the clear favorite' : 'leads'}: ${top.stores} of ${checked} run it${times ? `, ${times}` : ''}.`;
  } else {
    const next = rows.filter((r) => r.stores === second.stores);
    first = `${top.theme.name} is just ahead, on ${top.stores} of ${checked}. ${next.length > 3 ? `${upper(inWords(next.length))} others follow` : `${names(next)} ${next.length > 1 ? 'follow' : 'follows'}`} with ${second.stores}${next.length > 1 ? ' each' : ''}.`;
  }
  const isFree = (r: TradeTheme) => r.theme.price.is_free === true;
  /** The most used ones of a kind outside the lead, when they are few enough to name. */
  const best = (free: boolean) => {
    const kind = rows.filter((r) => !tied.includes(r) && isFree(r) === free);
    return kind.filter((r) => r.stores === kind[0]!.stores);
  };
  const costs = (r: TradeTheme) => (isFree(r) ? 'is free' : `costs ${priceText(r.theme)}`);
  let rest = '';
  if (tied.length === 2 && isFree(top) !== isFree(tied[1]!))
    rest = `${top.theme.name} ${costs(top)}, ${tied[1]!.theme.name} ${costs(tied[1]!)}.`;
  else if (!tied.some(isFree)) {
    const [free] = best(true);
    if (free)
      rest = `If you want a free one, they use ${free.theme.name} most (${pluralize(free.stores, 'store')}).`;
  } else if (tied.every(isFree)) {
    const paid = best(false);
    const it = tied.length === 1 ? `${top.theme.name} is free` : 'They are free';
    if (paid.length === 1)
      rest = `${it}. The paid theme they use most is ${paid[0]!.theme.name}, ${priceText(paid[0]!.theme)}, on ${paid[0]!.stores}.`;
    else if (paid.length <= 3 && paid.length > 0 && paid[0]!.stores >= 2)
      rest = `${it}. The paid themes they use most are ${names(paid)}, on ${paid[0]!.stores} each.`;
    else if (paid.length > 0)
      rest = `${it}. No paid theme stands out: none is on more than ${inWords(paid[0]!.stores)}.`;
  }
  return [first, rest].filter(Boolean).join(' ');
}

// ---- The other stores -------------------------------------------------------------------------
type Kinds = IndustryStack['themes'];
export interface Standing {
  title: string;
  text: string;
  parts: { label: string; value: number; display: string; text: string; highlight: boolean }[];
}

/** Where every store of the industry stands: bought, free, someone else's, its own, unknown. */
export function standing(kinds: Kinds, of: number, stores: string, others: string[]): Standing {
  const own = kinds.one_off;
  const known = kinds.paid + kinds.free;
  const share = own / of;
  const nowhere = `${own} of the ${of} (${pct(share)}) run a theme whose name we found on no other store: made for them, or renamed.`;
  const [title, text] =
    own > known
      ? [
          `More ${stores} run a theme of their own than one of these`,
          `${nowhere} We picked established brands, where that is common, so a low count above is no mark against a theme.`,
        ]
      : own >= known * 0.75
        ? [
            `${own === known ? 'Just as many' : 'Almost as many'} ${stores} run a theme of their own`,
            `${nowhere} ${own === known ? `The same number run` : `Slightly more, ${known}, run`} a theme you can install today.`,
          ]
        : [
            `Most ${stores} do without a theme of their own`,
            `Only ${own} of the ${of} (${pct(share)}) run one whose name we found on no other store. More of them, ${known}, run a theme you can install today.`,
          ];
  const part = (label: string, value: number, note: string, highlight = false) => ({
    label,
    value,
    display: String(value),
    text: note,
    highlight,
  });
  return {
    title,
    text,
    parts: [
      part(
        'One of the themes above',
        known,
        kinds.free && kinds.paid
          ? `${kinds.paid} paid, ${kinds.free} free`
          : 'Counted in the table',
        true,
      ),
      part('Custom or renamed', own, 'A name no other store uses'),
      part(
        'Another theme',
        kinds.other_named,
        others.length ? `Such as ${joinList(others.slice(0, 3))}` : 'One we have no page for yet',
      ),
      part('Not readable', kinds.undetected, 'The page does not name its theme'),
    ].filter((p) => p.value > 0),
  };
}

/** Real themes outside our list that the stores name, most common first: "Focal", "Pipeline". */
export function otherThemes(
  stores: readonly { theme: { theme: unknown; name: string | null } }[],
): string[] {
  const counts = new Map<string, number>();
  for (const { theme } of stores) {
    const name = theme.name?.trim() ?? '';
    if (!theme.theme && OTHER_THEMES.has(name.toLowerCase()))
      counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => n);
}

// ---- Checklist --------------------------------------------------------------------------------
export interface CheckRow {
  need: Need;
  label: string;
  /** One flag per column, in the order of `columns`. */
  has: boolean[];
}
export interface Checklist {
  columns: TradeTheme[];
  /** Features where the columns differ. */
  rows: CheckRow[];
  /** Features every column has, as phrases for one sentence. */
  shared: string[];
}
export function checklist(rows: readonly TradeTheme[], slug: string, max = 5): Checklist {
  // Themes seen twice or more; a thin trade fills up with the ones seen once.
  const twice = rows.filter((r) => r.stores >= 2);
  const columns = (twice.length >= 3 ? twice : rows).slice(0, max);
  const all = (NEEDS[slug] ?? []).map((need) => ({
    need,
    label: feature(need.item).label,
    has: columns.map((c) => c.has.includes(need)),
  }));
  return {
    columns,
    rows: all.filter((r) => r.has.includes(false)),
    shared: all.filter((r) => !r.has.includes(false)).map((r) => feature(r.need.item).phrase),
  };
}

/** The one-line finding above the checklist. */
export function checklistFinding({ columns, rows }: Checklist): string {
  const score = columns.map((c) => c.has.length);
  const most = Math.max(...score);
  const best = columns.filter((_, i) => score[i] === most);
  const gaps = rows.filter((r) => !r.has.includes(true));
  const lead =
    best.length === columns.length
      ? 'These themes list the same number of them.'
      : `Of these ${inWords(columns.length)}, ${names(best)} ${best.length > 1 ? 'list' : 'lists'} the most.`;
  return gaps.length
    ? `${lead} None of them has ${either(gaps.map((g) => feature(g.need.item).phrase))}, so plan an app for that.`
    : lead;
}

// ---- Questions --------------------------------------------------------------------------------
export function tradeQuestions(input: {
  rows: readonly TradeTheme[];
  check: Checklist;
  kinds: Kinds | null;
  industry: { slug: string; name: string };
  of: number;
  pairs: readonly Pick<ComparisonLink, 'href' | 'a' | 'b'>[];
}): Question[] {
  const { rows, check, kinds, industry, of, pairs } = input;
  const stores = tradeStores(industry);
  const store = aTradeStore(industry);
  const out: Question[] = [];
  const free = rows.filter((r) => r.theme.price.is_free);
  const paid = rows.filter((r) => r.theme.price.is_free === false && r.theme.price.cents);
  const known = rows.reduce((n, r) => n + r.stores, 0);

  if (free[0]) {
    const [a, b] = free;
    out.push({
      q: `What is the best free Shopify theme for ${store}?`,
      a: `Going by use, ${a!.theme.name}: ${pluralize(a!.stores, 'store')} of the ${of} we checked ${a!.stores === 1 ? 'runs' : 'run'} it${b ? `, against ${b.stores} on ${b.theme.name}` : ''}. ${
        a!.lacks.length
          ? `It does not list ${either(phrases(a!.lacks).slice(0, 3))}, so plan an app if you need that.`
          : 'It lists everything on our checklist for this trade.'
      }`,
      href: a!.theme.href,
      linkLabel: `See what ${a!.theme.name} can do`,
    });
  }
  if (paid.length > 0) {
    const cents = paid.map((r) => r.theme.price.cents!);
    const [low, high] = [Math.min(...cents), Math.max(...cents)];
    const n = paid.reduce((sum, r) => sum + r.stores, 0);
    const range =
      low === high ? formatPrice(low) : `between ${formatPrice(low)} and ${formatPrice(high)}`;
    out.push({
      q: `How much do ${stores} pay for a theme?`,
      a:
        known - n >= n
          ? `Often nothing: of the ${known} whose theme we know, ${known - n} use a free one. The other ${n} paid ${range}, once.`
          : `${upper(range)}, paid once. Of the ${known} whose theme we know, ${n} bought one and ${known - n} ${known - n === 1 ? 'uses' : 'use'} a free one.`,
      href: `/theme-finder?sells=${industry.slug}`,
      linkLabel: 'Set your own budget',
    });
  }
  if (kinds && kinds.one_off >= 5)
    out.push({
      q: `Do ${stores} need a custom theme?`,
      a:
        kinds.one_off > known
          ? `Many have one: ${kinds.one_off} of the ${of} we checked run a theme whose name we found nowhere else, so it was built for them or renamed. But ${known} run a theme anyone can install, so you do not need one to start.`
          : `No. ${known} of the ${of} we checked run a theme anyone can install, and ${kinds.one_off} run one whose name we found nowhere else, so built for them or renamed.`,
    });
  const [ask] = check.rows.filter((r) => r.has.includes(true));
  if (ask) {
    const yes = check.columns.filter((_, i) => ask.has[i]);
    const no = check.columns.filter((_, i) => !ask.has[i]);
    const what = feature(ask.need.item).phrase;
    out.push({
      q: `Which themes for ${stores} have ${what} built in?`,
      a: `Of the ones they run most, ${names(yes)} ${yes.length > 1 ? 'list' : 'lists'} it on the Shopify Theme Store. ${names(no)} ${no.length > 1 ? 'do' : 'does'} not.`,
    });
  }
  // The comparison closest to a real choice here: a free against a paid theme if there is one.
  const inTrade = (slug: string) => rows.find((r) => r.theme.slug === slug && r.stores >= 2);
  const [pair] = pairs
    .flatMap((p) => {
      const [a, b] = [inTrade(p.a.slug), inTrade(p.b.slug)];
      return a && b
        ? [{ p, x: a.stores >= b.stores ? a : b, y: a.stores >= b.stores ? b : a }]
        : [];
    })
    .sort(
      (m, n) =>
        Number(n.x.theme.price.is_free !== n.y.theme.price.is_free) -
          Number(m.x.theme.price.is_free !== m.y.theme.price.is_free) ||
        n.x.stores + n.y.stores - m.x.stores - m.y.stores,
    );
  if (pair) {
    const { p, x, y } = pair;
    const priced = (t: TradeTheme) => (t.theme.price.is_free ? 'free' : priceText(t.theme));
    const same = priced(x) === priced(y);
    const total = x.has.length + x.lacks.length;
    out.push({
      q: `${x.theme.name} or ${y.theme.name} for ${store}?`,
      a: `${x.stores === y.stores ? `They are level here, on ${x.stores} stores each` : `More ${stores} run ${x.theme.name} (${x.stores}) than ${y.theme.name} (${y.stores})`}. ${same ? (x.theme.price.is_free ? 'Both are free' : `Both cost ${priced(x)}`) : `${x.theme.name} is ${priced(x)}, ${y.theme.name} is ${priced(y)}`}. On our checklist ${x.has.length === y.has.length ? `both have ${x.has.length} of ${total} features` : `${x.theme.name} has ${x.has.length} of ${total} features and ${y.theme.name} ${y.has.length}`}.`,
      href: p.href,
      linkLabel: 'Compare the two side by side',
    });
  }
  return out;
}
