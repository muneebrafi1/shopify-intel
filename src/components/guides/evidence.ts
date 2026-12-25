/** What the guides say about the sample, in one place. */
import { formatCount } from '~/lib/format';
import type { IndustryStacks } from '~/server/api/v1/types';
import { dateRange } from './text';

/** Kept short on purpose: it sits in the byline of every guide. */
export const sampleLine = (stacks: Pick<IndustryStacks, 'sample'>): string =>
  `Counted on ${formatCount(stacks.sample.stores)} hand-picked stores, scanned ${dateRange(
    stacks.sample.scanned_from,
    stacks.sample.scanned_to,
  )}.`;

export const latest = (...dates: (string | null | undefined)[]): string =>
  dates
    .flatMap((d) => (d ? [d.slice(0, 10)] : []))
    .sort()
    .pop() ?? '';
