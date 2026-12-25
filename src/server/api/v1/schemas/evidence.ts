/** Counts across the hand-picked stores that the guides are written from. */
import { z } from 'zod';
import {
  AppRefSchema,
  CategoryRefSchema,
  DeviceEnum,
  PageTypeEnum,
  PriceSchema,
  SectionCardSchema,
  SectionTypeRefSchema,
  StoreRefSchema,
  ThemeRefSchema,
  int,
  named,
} from './common.ts';

// ---------------------------------------------------------------------------------------------
// Page anatomy
// ---------------------------------------------------------------------------------------------
export const GetPageAnatomyInput = z.object({
  page_type: PageTypeEnum.default('home'),
  device: DeviceEnum.default('desktop'),
  examples: int().min(0).max(8).default(0).describe('Real crops returned per section type.'),
  prefer: z
    .array(z.string().regex(/^[a-z0-9.-]{3,253}$/))
    .max(20)
    .optional()
    .describe('Store domains whose crops come first in `examples`, comma-separated.'),
});

export const AnatomySectionSchema = named(
  'AnatomySection',
  z.object({
    type: SectionTypeRefSchema,
    pages: int().describe('Pages with at least one section of this type.'),
    share: z.number().describe('pages / sample.pages, 0..1.'),
    repeated: z.number().describe('Of those pages, the share that use it more than once, 0..1.'),
    position: z
      .number()
      .describe('Median distance of the first one from the top, as a part of the page, 0..1.'),
    top_px: int().describe('The same distance in CSS px.'),
    examples: z.array(SectionCardSchema),
  }),
);

export const PageOutlineSchema = named(
  'PageOutline',
  z.object({
    store: StoreRefSchema,
    height: int().describe('CSS px of the whole page.'),
    sections: z.array(z.object({ type: SectionTypeRefSchema, y: int(), height: int() })),
  }),
);

export const PageAnatomySchema = named(
  'PageAnatomy',
  z.object({
    page_type: PageTypeEnum,
    device: DeviceEnum,
    sample: z.object({
      pages: int().describe('One captured page per hand-picked store.'),
      whole_page: z
        .boolean()
        .describe('True when only pages captured down to their footer are counted.'),
      captured_from: z.string().nullable(),
      captured_to: z.string().nullable(),
    }),
    median_sections: z
      .number()
      .describe('Sections per page, without announcement bar, header, breadcrumbs and footer.'),
    median_height: int().describe('CSS px.'),
    viewport_height: int().describe('CSS px of one screen on this device.'),
    sections: z.array(AnatomySectionSchema).describe('In the order they usually appear.'),
    openings: z
      .array(z.object({ types: z.array(SectionTypeRefSchema), pages: int(), share: z.number() }))
      .describe(
        'Most common first three sections under the header; a section repeated back to back counts once.',
      ),
    outlines: z.array(PageOutlineSchema).describe('A few whole pages, section by section.'),
  }),
);

// ---------------------------------------------------------------------------------------------
// Industry stacks
// ---------------------------------------------------------------------------------------------
export const IndustryStackSchema = named(
  'IndustryStack',
  z.object({
    industry: CategoryRefSchema.nullable().describe('Null for all stores together.'),
    stores: int(),
    apps_median: z.number(),
    themes: z.object({
      free: int().describe('On a free theme we have a profile for.'),
      paid: int().describe('On a paid theme we have a profile for.'),
      other_named: int().describe('On another theme name that at least two scanned stores share.'),
      one_off: int().describe('On a theme name no other scanned store has, or a custom theme.'),
      undetected: int().describe('No theme name found.'),
      free_apps_median: z.number().describe('Median apps per store on those free themes.'),
      paid_apps_median: z.number().describe('Median apps per store on those paid themes.'),
      top: z
        .array(z.object({ theme: ThemeRefSchema, price: PriceSchema, stores: int() }))
        .describe('Up to three themes with a profile, most stores first.'),
    }),
    jobs: z
      .array(
        z.object({
          category: CategoryRefSchema,
          stores: int(),
          share: z.number().describe('Stores running at least one app for the job, 0..1.'),
          several: int().describe('Of those stores, how many run two or more apps for it.'),
          apps: z.array(z.object({ app: AppRefSchema, stores: int() })).describe('Top two.'),
        }),
      )
      .describe('Every app job in the same order, so rows line up between industries.'),
  }),
);

export const ListIndustryStacksOutput = named(
  'IndustryStacks',
  z.object({
    sample: z.object({
      stores: int(),
      scanned_from: z.string(),
      scanned_to: z.string(),
      source: z.string().describe('Key into meta.sources.'),
    }),
    app_counts: z
      .array(z.object({ apps: int(), stores: int() }))
      .describe('How many stores have exactly this many detected apps.'),
    overall: IndustryStackSchema,
    industries: z.array(IndustryStackSchema).describe('Largest first.'),
  }),
);

export type GetPageAnatomyInput = z.input<typeof GetPageAnatomyInput>;
export type AnatomySection = z.infer<typeof AnatomySectionSchema>;
export type PageOutline = z.infer<typeof PageOutlineSchema>;
export type PageAnatomy = z.infer<typeof PageAnatomySchema>;
export type IndustryStack = z.infer<typeof IndustryStackSchema>;
export type IndustryStacks = z.infer<typeof ListIndustryStacksOutput>;
