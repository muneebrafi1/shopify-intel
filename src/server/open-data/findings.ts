/**
 * What each table on /data shows: a heading worked out from its rows, and the few rows that back it.
 */
import type { Table, TableSlug } from './tables';

type Row = Table['rows'][number];
const n = (row: Row | undefined, key: string): number => Number(row?.[key] ?? 0);
const pct = (value: number): string =>
  value > 0 && value < 1 ? 'under 1%' : `${Math.round(value)}%`;
const lower = (value: unknown): string => String(value ?? '').toLowerCase();
/** The rows with the highest and the lowest number, when they differ. */
function ends(rows: readonly Row[], key: string): [Row, Row] | null {
  const sorted = [...rows].sort((a, b) => n(b, key) - n(a, key));
  const [high, low] = [sorted[0], sorted[sorted.length - 1]];
  return high && low && n(high, key) > n(low, key) ? [high, low] : null;
}

interface Finding {
  title: string;
  rows: readonly Row[];
}
const byShare = (a: Row, b: Row) => n(b, 'share_percent') - n(a, 'share_percent');
/** Parts every page has, which say nothing about how a store builds it. */
const FRAME = ['Announcement bar', 'Header', 'Footer', 'Breadcrumbs'];

const FINDINGS: Record<TableSlug, (t: Table) => Finding | null> = {
  'theme-use': ({ rows }) => {
    const [a, b] = rows;
    return a && b && n(a, 'stores') > n(b, 'stores')
      ? {
          title: `${a.theme} is on ${pct(n(a, 'share_percent'))} of stores, ${b.theme} on ${pct(n(b, 'share_percent'))}`,
          rows,
        }
      : null;
  },
  'app-use-by-job': ({ rows }) => {
    const [a, b] = [...rows].sort((x, y) => n(y, 'stores') - n(x, 'stores'));
    const jobs = new Set<unknown>();
    return a && b && n(a, 'stores') > n(b, 'stores')
      ? {
          title: `${a.app} is on ${pct(n(a, 'share_percent'))} of stores, no other app on more than ${pct(Math.ceil(n(b, 'share_percent')))}`,
          // The leader of each job.
          rows: rows.filter((r) => !jobs.has(r.job) && jobs.add(r.job)),
        }
      : null;
  },
  'stores-by-industry': ({ rows: [all, ...industries] }) => {
    const [high, low] = ends(industries, 'apps_median') ?? [];
    return all && high && low
      ? {
          title: `The middle ${lower(high.industry)} store runs ${high.apps_median} apps, the middle ${lower(low.industry)} store ${low.apps_median}`,
          rows: [all, ...industries.sort((a, b) => n(b, 'apps_median') - n(a, 'apps_median'))],
        }
      : null;
  },
  'theme-use-by-industry': ({ rows }) => {
    const [high] =
      ends(
        rows.filter((r) => n(r, 'stores') >= 5),
        'share_percent',
      ) ?? [];
    return high
      ? {
          title: `${high.theme} is strongest in ${lower(high.industry)}: ${high.stores} of ${high.stores_checked} stores`,
          rows: rows.filter((r) => r.theme === high.theme).sort(byShare),
        }
      : null;
  },
  'app-jobs-by-industry': (t) => {
    const rows = t.rows.filter((r) => r.industry !== 'All stores');
    const jobs = [...new Set(rows.map((r) => r.job))].flatMap((job) => {
      const pair = ends(
        rows.filter((r) => r.job === job),
        'share_percent',
      );
      return pair ? [{ job, pair }] : [];
    });
    const gap = (p: [Row, Row]) => n(p[0], 'share_percent') - n(p[1], 'share_percent');
    const [widest] = jobs.sort((a, b) => gap(b.pair) - gap(a.pair));
    if (!widest) return null;
    const [high, low] = widest.pair;
    return {
      title: `${widest.job}: ${pct(n(high, 'share_percent'))} of ${lower(high.industry)} stores have an app for it, ${pct(n(low, 'share_percent'))} of ${lower(low.industry)} stores`,
      rows: rows.filter((r) => r.job === widest.job).sort(byShare),
    };
  },
  'section-order': ({ rows }) => {
    const home = rows.filter((r) => r.page_type === 'home' && r.screen === 'desktop');
    const [a, b] = home.filter((r) => !FRAME.includes(String(r.section))).sort(byShare);
    return a && b
      ? {
          title: `${pct(n(a, 'share_percent'))} of home pages have a ${lower(a.section)}, ${pct(n(b, 'share_percent'))} a ${lower(b.section)}`,
          // From the top down to the later of the two.
          rows: home.slice(0, Math.max(home.indexOf(a), home.indexOf(b), 5) + 1),
        }
      : null;
  },
};

const ROWS = 6;
/** Falls back to the table's own name and first rows when there is little to compare. */
export function finding(t: Table): Finding {
  const found = FINDINGS[t.slug](t) ?? { title: t.title, rows: t.rows };
  return { ...found, rows: found.rows.slice(0, t.slug === 'section-order' ? 12 : ROWS) };
}
