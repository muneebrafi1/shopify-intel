/**
 * What it takes to start with the same theme and apps, added up from listed prices: the theme
 * once, then the lowest paid plan of every app without a free plan. A part whose price we do not
 * have is counted as missing, never as free, and the wording says so.
 */
import type { AppListItem } from '~/server/api/v1/types';
import { formatPrice, pluralize } from '~/lib/format';

export interface CostTheme {
  /** Label of its row: "Prestige theme", or "Theme" when it has no name. */
  name: string;
  /** 0 = free, null = no price, for the reason in `note`. */
  cents: number | null;
  /** Said instead of a price: "Custom, not for sale", "Not known", "Price not listed". */
  note: string;
}
export interface SetupCost {
  title: string;
  /** What we can add up: "$400 once, then from $49 a month". */
  total: string;
  /** The same for one line near the top of the page. */
  short: string;
  /** Something has no price we know, so the total leaves it out. */
  partial: boolean;
  rows: { label: string; value: string }[];
}

type Priced = Pick<AppListItem, 'pricing'>;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** `found`: every app we found, including ones without a listing we could read. */
export function setupCost(theme: CostTheme, apps: readonly Priced[], found: number): SetupCost {
  const free = apps.filter((a) => a.pricing.free_plan).length;
  const paid = apps.filter((a) => !a.pricing.free_plan && (a.pricing.from_cents ?? 0) > 0);
  const unlisted = Math.max(0, found - free - paid.length);
  const cents = paid.reduce((n, a) => n + a.pricing.from_cents!, 0);
  const monthly = `from ${formatPrice(Math.round(cents / 100) * 100)} a month`;
  const what = theme.cents === null ? 'apps' : 'setup';

  const freeApps = unlisted
    ? `${free} of ${found} apps are free to install`
    : found === 1
      ? 'the app is free to install'
      : `all ${found} apps are free to install`;
  const once =
    theme.cents === null ? null : theme.cents ? `${formatPrice(theme.cents)} once` : 'free theme';
  const total = paid.length
    ? [once, monthly].filter(Boolean).join(', then ')
    : [once, freeApps].filter(Boolean).join(', ');

  return {
    title: `What it costs to start with the same ${what}`,
    total: cap(total),
    short: `Same ${what}: ${once ? total : total.replace(/ apps are /, ' ')}${
      unlisted && paid.length ? `, ${pluralize(unlisted, 'price')} not listed` : ''
    }`,
    partial: theme.cents === null || unlisted > 0,
    rows: [
      {
        label: theme.name,
        value:
          theme.cents === null
            ? theme.note
            : theme.cents
              ? `${formatPrice(theme.cents)} once`
              : 'Free',
      },
      ...(free ? [{ label: pluralize(free, 'app'), value: 'Free to install' }] : []),
      ...(paid.length ? [{ label: pluralize(paid.length, 'paid app'), value: cap(monthly) }] : []),
      ...(unlisted ? [{ label: pluralize(unlisted, 'app'), value: 'Price not listed' }] : []),
    ],
  };
}
