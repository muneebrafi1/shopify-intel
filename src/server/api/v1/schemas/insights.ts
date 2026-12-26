/** What the hand-picked stores run, overall and per industry. */
import { z } from 'zod';
import {
  AppRefSchema,
  CategoryRefSchema,
  PriceSchema,
  ThemeRefSchema,
  int,
  named,
} from './common.ts';

export const GetInsightsInput = z.object({
  category: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{0,60}$/)
    .optional()
    .describe('Store industry slug, e.g. jewelry. Omit for all hand-picked stores.'),
  per_job: z.coerce.number().int().min(1).max(12).default(5).describe('Apps returned per job.'),
  plans: z
    .boolean()
    .default(false)
    .describe('true = each app also carries its listed monthly plans (apps[].plans).'),
});

const share = () => z.number().describe('0..1 of the stores in the sample.');
const overall = () =>
  z.number().describe('The same share across every hand-picked store, for comparison.');

export const InsightThemeSchema = named(
  'InsightTheme',
  z.object({
    theme: ThemeRefSchema,
    price: PriceSchema,
    stores: int(),
    share: share(),
    overall_share: overall(),
  }),
);

export const PlanStepSchema = named(
  'PlanStep',
  z.object({
    name: z.string().describe('Name of the plan on the App Store listing.'),
    cents: int().describe('USD cents a month; 0 = a free plan a live store can stay on.'),
    limit: z
      .string()
      .nullable()
      .describe("What caps the plan, as listed, e.g. 'Up to 250 active profiles'."),
  }),
);

export const InsightAppSchema = named(
  'InsightApp',
  z.object({
    app: AppRefSchema,
    stores: int(),
    share: share(),
    overall_share: overall(),
    rating: z.number().nullable(),
    from_cents: int().nullable().describe('Cheapest paid plan per month, when known.'),
    free_plan: z.boolean().nullable(),
    plans: z
      .array(PlanStepSchema)
      .optional()
      .describe('With plans=true: monthly plans, cheapest first. Empty when none is listed.'),
  }),
);

export const InsightJobSchema = named(
  'InsightJob',
  z.object({
    category: CategoryRefSchema.describe('The job: an app category such as Reviews.'),
    stores: int().describe('Stores running at least one app for this job.'),
    share: share(),
    overall_share: overall(),
    apps: z.array(InsightAppSchema),
  }),
);

export const IndustrySchema = named(
  'Industry',
  z.object({
    slug: z.string(),
    name: z.string(),
    href: z.string(),
    stores: int(),
    top_theme: ThemeRefSchema.nullable().describe('Most used theme we have a profile for.'),
  }),
);

export const InsightsSchema = named(
  'Insights',
  z.object({
    industry: IndustrySchema.nullable().describe('Set when `category` was given.'),
    sample: z.object({
      stores: int().describe('Hand-picked stores the shares are measured against.'),
      as_of: z.string(),
      scanned_from: z.string().describe('First and last day on which we last read a store.'),
      scanned_to: z.string(),
      source: z.string().describe('Key into meta.sources.'),
    }),
    apps_per_store: z.object({ median: z.number(), overall_median: z.number() }),
    themes: z.object({
      identified: int().describe('Stores on a theme we have a profile for.'),
      free: int(),
      paid: int(),
      items: z.array(InsightThemeSchema),
    }),
    jobs: z.array(InsightJobSchema).describe('App jobs, most common first.'),
    industries: z.array(IndustrySchema).describe('Every industry, largest first.'),
  }),
);

export type Insights = z.infer<typeof InsightsSchema>;
export type InsightJob = z.infer<typeof InsightJobSchema>;
export type InsightApp = z.infer<typeof InsightAppSchema>;
export type PlanStep = z.infer<typeof PlanStepSchema>;
export type InsightTheme = z.infer<typeof InsightThemeSchema>;
export type Industry = z.infer<typeof IndustrySchema>;
export type GetInsightsInput = z.input<typeof GetInsightsInput>;
