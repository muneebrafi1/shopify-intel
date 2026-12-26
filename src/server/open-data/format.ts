/** Tables as files: CSV for spreadsheets, JSON with the notes that belong to the numbers. */
import { SITE_NAME } from '~/config/site';
import type { Cell, Table } from './tables';

/** RFC 4180, and no cell a spreadsheet would run as a formula. */
export function csvCell(value: Cell): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Names with plain hyphens, so "Global-e" can be found and matched. */
const plain = (value: Cell): Cell =>
  typeof value === 'string' ? value.replace(/[\u2010\u2011]/g, '-').replace(/\u00a0/g, ' ') : value;

export const toCsv = (t: Table): string =>
  [
    t.columns.map((c) => c.key),
    ...t.rows.map((row) => t.columns.map((c) => csvCell(plain(row[c.key] ?? null)))),
  ]
    .map((cells) => `${cells.join(',')}\r\n`)
    .join('');

/** Agrees with "Reusing our data" on /terms: quote and chart freely, do not copy the whole set. */
export const REUSE =
  'Free to quote, chart and share with credit and a link. Do not republish the full set as your own database or sell it.';
export const LIMITS =
  'We picked these stores by hand and they lean to well-known brands, so the shares are not shares of all Shopify stores. Apps that leave no trace on public pages are missing.';

/** One line to put under a chart: who, which table, counted on what, and where. */
export const citation = (t: Pick<Table, 'title' | 'counted'>, page: string): string =>
  `${SITE_NAME}, “${t.title}”, counted on ${t.counted}. ${page}`;

export function toJson(t: Table, origin: string): string {
  const page = new URL('/data', origin).href;
  return `${JSON.stringify(
    {
      name: t.title,
      description: t.about,
      counted_on: t.counted,
      read_from: t.from,
      read_to: t.to,
      limits: [LIMITS, t.note].filter(Boolean).join(' '),
      reuse: REUSE,
      terms: new URL('/terms#reusing-data', origin).href,
      cite: citation(t, `${page}#${t.slug}`),
      columns: t.columns.map((c) => ({ name: c.key, description: c.about })),
      rows: t.rows.map((row) =>
        Object.fromEntries(t.columns.map((c) => [c.key, plain(row[c.key] ?? null)])),
      ),
    },
    null,
    1,
  )}\n`;
}

/** "<brand>-theme-use-2026-12-01.csv" */
export const fileName = (t: Pick<Table, 'slug' | 'to'>, ext: 'csv' | 'json'): string =>
  `${SITE_NAME.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${t.slug}-${t.to}.${ext}`;
