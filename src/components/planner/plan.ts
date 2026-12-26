/**
 * The arithmetic and the address of a plan, shared by the page and its script so both always say
 * the same. No imports from the server, no DOM. Tested in tests/unit/stack-planner.test.ts.
 *
 * A plan lives in the address and names every app, so a saved plan keeps its apps when the
 * suggestions change: /stack-planner?for=beauty&apps=klaviyo,yotpo.1500&theme=prestige. A number
 * after an app is the monthly price in cents of the plan chosen; without one it is the cheapest.
 */

/** A monthly plan of an app, cheapest first in every list. `cents` 0 = free. */
export interface Step {
  name: string;
  cents: number;
  limit: string | null;
}
/** What is known about an app's price. */
export interface Priced {
  steps: readonly Step[];
  /** No monthly price, but the listing says the app is free to install. */
  install: boolean;
}
/** The choice for one job. `cents` null = the app has no monthly price we know. */
export interface Pick {
  on: boolean;
  app: string;
  cents: number | null;
}
export type Picks = Record<string, Pick>;

export const PATH = '/stack-planner';

// ---- Money ------------------------------------------------------------------------------------
/** 1499 → "$14.99", 14900 → "$149". */
export const money = (cents: number): string =>
  `$${(cents / 100).toLocaleString('en-US', {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
/** Sums are shown in whole dollars. */
export const dollars = (cents: number): string => money(Math.round(cents / 100) * 100);

export const firstPaid = (p: Priced): Step | null => p.steps.find((s) => s.cents > 0) ?? null;
export const freeStep = (p: Priced): Step | null => p.steps.find((s) => s.cents === 0) ?? null;

/** An app's price in one line, for a list of choices. */
export function priceLine(p: Priced): string {
  const paid = firstPaid(p);
  if (freeStep(p)) return paid ? `Free plan, then from ${money(paid.cents)} a month` : 'Free';
  if (paid) return `From ${money(paid.cents)} a month`;
  return p.install ? 'Free to install' : 'Price not listed';
}

/** The same, short, where the column already says it is a monthly price. */
export function priceShort(p: Priced): string {
  const paid = firstPaid(p);
  if (freeStep(p)) return paid ? `Free, then ${money(paid.cents)} a month` : 'Free';
  return priceLine(p);
}

/** A plan's name for a list: "Free plan", "Starter, free", "Essential, $19". */
export function stepLabel(s: Step): string {
  if (s.cents === 0 && /free/i.test(s.name)) return 'Free plan';
  return `${s.name.replace(/ plan$/i, '')}, ${s.cents ? money(s.cents) : 'free'}`;
}

/** The plan with this price, else the cheapest. */
export const stepAt = (p: Priced, cents: number | null | undefined): Step | null =>
  p.steps.find((s) => s.cents === cents) ?? p.steps[0] ?? null;

// ---- Totals -----------------------------------------------------------------------------------
export interface Line extends Priced {
  name: string;
  cents: number | null;
}
export interface Totals {
  apps: number;
  /** Cents a month for the plans chosen. */
  monthly: number;
  /** The same with every free plan replaced by the app's first paid plan. */
  grown: number;
  /** Twelve months, and the theme once. */
  year: number;
  /** No price is known: not in the sums. */
  unpriced: string[];
  /** Free to install without a listed monthly price: in the sums as $0. */
  install: string[];
}

export function totals(lines: readonly Line[], themeCents = 0): Totals {
  let monthly = 0;
  let grown = 0;
  for (const l of lines) {
    monthly += l.cents ?? 0;
    grown += l.cents || (firstPaid(l)?.cents ?? 0);
  }
  return {
    apps: lines.length,
    monthly,
    grown,
    year: monthly * 12 + themeCents,
    unpriced: lines.filter((l) => l.cents === null && !l.install).map((l) => l.name),
    install: lines.filter((l) => l.cents === null && l.install).map((l) => l.name),
  };
}

// ---- Sentences both sides write ---------------------------------------------------------------
export const listed = (xs: readonly string[], last = 'and'): string =>
  xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} ${last} ${xs[xs.length - 1]}`;

export const appsWord = (n: number): string => `${n} ${n === 1 ? 'app' : 'apps'}`;

/** What the total cannot say. Empty when every app has a price. */
export function leftOut(t: Totals): string {
  const [no, install] = [t.unpriced, t.install];
  return [
    no.length &&
      `We found no monthly price for ${listed(no)}, so ${no.length === 1 ? 'it is' : 'they are'} not in this total.`,
    install.length &&
      `${listed(install)} ${install.length === 1 ? 'is' : 'are'} free to install; check what ${install.length === 1 ? 'it charges' : 'they charge'} for use.`,
  ]
    .filter(Boolean)
    .join(' ');
}

// ---- The address ------------------------------------------------------------------------------
export interface Address {
  industry: string | null;
  /** The apps in the plan, each with its price when it is not the app's cheapest. */
  apps: readonly { slug: string; cents?: number | null | undefined }[];
  theme?: string | null | undefined;
}
export function planHref({ industry, apps, theme }: Address): string {
  const q = [
    industry ? `for=${industry}` : '',
    `apps=${apps.map((a) => (a.cents === null || a.cents === undefined ? a.slug : `${a.slug}.${a.cents}`)).join(',')}`,
    theme ? `theme=${theme}` : '',
  ];
  return `${PATH}?${q.filter(Boolean).join('&')}`;
}

/** "klaviyo,yotpo.1500" → the apps asked for, each once. */
export function readApps(value: string): { slug: string; cents: number | null }[] {
  const seen = new Set<string>();
  return value
    .toLowerCase()
    .split(',')
    .slice(0, 40)
    .flatMap((part) => {
      const m = /^\s*([a-z0-9][a-z0-9_-]{0,80})(?:\.(\d{1,7}))?\s*$/.exec(part);
      if (!m || seen.has(m[1]!)) return [];
      seen.add(m[1]!);
      return [{ slug: m[1]!, cents: m[2] === undefined ? null : Number(m[2]) }];
    });
}

// ---- The plan as plain text -------------------------------------------------------------------
export interface TextLine extends Line {
  job: string;
  href: string;
}
export function planText(input: {
  title: string;
  lines: readonly TextLine[];
  theme?: { name: string; cents: number; href: string } | null | undefined;
  origin: string;
  href: string;
}): string {
  const { title, lines, theme, origin, href } = input;
  const t = totals(lines, theme?.cents ?? 0);
  const row = (l: TextLine) => {
    const step = stepAt(l, l.cents);
    const price = step
      ? step.cents
        ? `${money(step.cents)} a month (${step.name})`
        : 'free plan'
      : priceLine(l).toLowerCase();
    return `${l.job}: ${l.name}, ${price}, ${origin}${l.href}`;
  };
  return [
    title,
    '',
    ...lines.map(row),
    ...(theme
      ? [
          `Theme: ${theme.name}, ${theme.cents ? `${money(theme.cents)} once` : 'free'}, ${origin}${theme.href}`,
        ]
      : []),
    '',
    `Total: ${dollars(t.monthly)} a month, ${dollars(t.year)} in the first year`,
    ...(t.grown > t.monthly ? [`When the free plans run out: ${dollars(t.grown)} a month`] : []),
    ...(leftOut(t) ? [leftOut(t)] : []),
    `Open or change this plan: ${origin}${href}`,
  ].join('\n');
}
