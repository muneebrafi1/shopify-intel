/**
 * The frame of every markdown page: the answer first, where to link and how fresh it is, the facts,
 * then how the numbers were counted. Builders return a Doc, a redirect, or null for "no such page";
 * nothing here knows about the Worker, so tests run them on the seeded database.
 */
import { SITE_NAME } from '~/config/site';
import { formatCount, formatDate } from '~/lib/format';
import { dateRange } from '~/components/guides/text';
import type { ApiClient } from '~/server/api/v1/client';
import type { ResponseMeta } from '~/server/api/v1/schemas/envelope';
import { isApiError } from '~/server/api/v1/errors';
import {
  address,
  blocks,
  linker,
  list,
  mark,
  section,
  type Inline,
  type Link,
  type Md,
} from './md';

export interface Ctx {
  api: ApiClient;
  /** Origin of the public site, for links that leave the document. */
  origin: string;
}
export interface Doc {
  /** Path of the page this is the text of. */
  path: string;
  body: string;
}
export type Built = Doc | { redirect: string } | null;

export interface DocParts {
  origin: string;
  path: string;
  /** Like every H1 on the site, without the platform's name. */
  title: string;
  /** One or two sentences that settle the question. */
  answer: Inline;
  /** What was read and when: "Store read: 17 Nov 2026". */
  dates: Inline[];
  /** The same facts as JSON, a path under /api/v1. */
  json?: string;
  body: Inline[];
  /** How the numbers in this document were counted. */
  counted: Inline[];
}

export function renderDoc(p: DocParts): Doc {
  const link = linker(p.origin);
  const page = address(p.path, p.origin);
  const text = blocks([
    mark`# ${p.title}`,
    p.answer,
    list([
      mark`Page to cite: ${page}`,
      ...p.dates,
      p.json ? mark`Same facts as JSON: ${address(p.json, p.origin)}` : null,
    ]),
    ...p.body,
    section(
      'How this was counted',
      list([...p.counted, mark`Method and limits: ${link('How we check stores', '/methodology')}`]),
    ),
    section(
      'Use it',
      mark`Quote any fact here with a link to ${page}. Name ${SITE_NAME}, the date above and what the number was counted on (${link('terms', '/terms')}). Every store, theme, app, comparison and guide on this site has a text version like this one: add .md to its address.`,
    ),
  ]);
  return { path: p.path, body: `${text.text}\n` };
}

// ---- Dates and notes every kind of page repeats -------------------------------------------
export interface Sample {
  stores: number;
  from: string;
  to: string;
}
/** "17 Nov to 1 Dec 2026" */
export const sampleDates = (s: Pick<Sample, 'from' | 'to'>): string => dateRange(s.from, s.to);

export const sampleNote = (stores: number, dates?: Pick<Sample, 'from' | 'to'>): string =>
  `Use is counted on the ${formatCount(stores)} Shopify stores we picked by hand${dates ? ` and read ${sampleDates(dates)}` : ''}. They lean to well-known brands, so never quote a share as "of all Shopify stores".`;
export const TRACE_NOTE =
  'We read what a store’s public pages load. An app that leaves no trace there is missing, so "not found" does not mean "not used".';
export const APP_STORE_NOTE =
  'Prices, ratings and review counts are the Shopify App Store’s, on the day we read each listing. They are not ours.';
export const THEME_STORE_NOTE =
  'Theme prices, features and reviews are the Shopify Theme Store’s, on the day we read each page.';

/** Days on which the stores behind the numbers were read. */
export const sampleOf = (s: {
  stores: number;
  scanned_from: string;
  scanned_to: string;
}): Sample => ({ stores: s.stores, from: s.scanned_from, to: s.scanned_to });

export const readOn = (what: string, day: string | null | undefined): Md | null =>
  day ? mark`${what} read: ${formatDate(day)}` : null;
/** The day of the newest store in a count. */
export const countedOn = (day: string): Md => mark`Stores counted as of: ${formatDate(day)}`;
/** The day the last listing or theme page was read. */
export const sourceDate = (meta: ResponseMeta, key: 'shopify-app-store' | 'shopify-theme-store') =>
  meta.sources[key]?.as_of ?? null;

// ---- Small shared pieces ------------------------------------------------------------------
/** 0.2376 → "24%", 0.034 → "3.4%", above zero but tiny → "under 0.1%". */
export function pct(share: number): string {
  const p = share * 100;
  if (p === 0) return '0%';
  if (p < 0.1) return 'under 0.1%';
  return `${p >= 10 ? Math.round(p) : p.toFixed(1).replace(/\.0$/, '')}%`;
}
/** "35 of the 980 stores we checked (3.6%)" */
export const outOf = (n: number, of: number, what = 'stores'): string =>
  `${formatCount(n)} of the ${formatCount(of)} ${what} we checked (${pct(of > 0 ? n / of : 0)})`;

/** The API answers 404 for what is unknown, hidden or not a page; bad input is no page either. */
export async function orNull<T>(work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch (err) {
    if (isApiError(err) && err.status < 500) return null;
    throw err;
  }
}
/** For blocks a page can do without. */
export const optional = <T>(work: Promise<T>): Promise<T | null> => work.catch(() => null);

export type { Inline, Link, Md };
