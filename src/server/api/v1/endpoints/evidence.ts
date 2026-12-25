/** Counts across the hand-picked stores: how pages are built and what each industry runs. */
import { z } from 'zod';
import { listIndustryStacks } from '../../../repo/industry-stacks.ts';
import { getPageAnatomy } from '../../../repo/page-anatomy.ts';
import { defineEndpoint } from '../define.ts';
import {
  GetPageAnatomyInput,
  ListIndustryStacksOutput,
  PageAnatomySchema,
} from '../schemas/evidence.ts';

export const getPageAnatomyEndpoint = defineEndpoint({
  id: 'getPageAnatomy',
  method: 'GET',
  path: '/page-anatomy',
  summary: 'How stores build a page',
  description:
    'Which sections the hand-picked stores put on a page type, how far down each one starts, how pages open under the header, and a few whole pages as outlines. Counted from real captures only.',
  tags: ['Sections'],
  cache: 'public',
  input: GetPageAnatomyInput,
  output: PageAnatomySchema,
  handler: async (input, ctx) => ({ data: await getPageAnatomy(ctx, input) }),
});

export const listIndustryStacksEndpoint = defineEndpoint({
  id: 'listIndustryStacks',
  method: 'GET',
  path: '/insights/industries',
  summary: 'Every industry side by side',
  description:
    'For each store industry and for all hand-picked stores: free, paid and custom themes, median apps per store, and the share of stores with an app for each job with its two most used apps. getInsights goes deeper on one industry.',
  tags: ['Stores'],
  cache: 'public',
  input: z.object({}),
  output: ListIndustryStacksOutput,
  handler: async (_input, ctx) => ({ data: await listIndustryStacks(ctx) }),
});
