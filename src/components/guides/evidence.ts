/** What the guides say about the sample, in one place. */
import { formatCount } from '~/lib/format';
import type { IndustryStacks, PageAnatomy } from '~/server/api/v1/types';
import { dateRange } from './text';

type Sampled = Pick<IndustryStacks, 'sample'>;
/** Both listIndustryStacks and getInsights carry the days. */
type Scanned = { sample: Pick<IndustryStacks['sample'], 'scanned_from' | 'scanned_to'> };

/**
 * "17 Nov to 1 Dec 2026": the days on which we last read the stores behind the numbers. Every
 * page that dates its numbers uses this, so they all say the same.
 */
export const scanDates = ({ sample }: Scanned): string =>
  dateRange(sample.scanned_from, sample.scanned_to);

/** Kept short on purpose: it sits in the byline of every guide. */
export const sampleLine = (stacks: Sampled): string =>
  `Counted on ${formatCount(stacks.sample.stores)} hand-picked stores, scanned ${scanDates(stacks)}.`;

/** The same byline for guides that count captured pages, also when there are none to count yet. */
export function captureLine(sample: PageAnatomy['sample'], what: string): string {
  if (sample.pages === 0)
    return `Written from the pages of stores we picked by hand. We have no ${what} to count right now.`;
  const when =
    sample.captured_from && sample.captured_to
      ? ` ${dateRange(sample.captured_from, sample.captured_to)}`
      : '';
  return `Counted on ${formatCount(sample.pages)} ${what}, captured at desktop size${when}.`;
}

export const latest = (...dates: (string | null | undefined)[]): string =>
  dates
    .flatMap((d) => (d ? [d.slice(0, 10)] : []))
    .sort()
    .pop() ?? '';
