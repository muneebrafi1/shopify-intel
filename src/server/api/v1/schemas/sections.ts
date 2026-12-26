import { z } from 'zod';
import {
  DeviceEnum,
  FacetSchema,
  PageTypeEnum,
  ScreenshotDetailSchema,
  SectionCardSchema,
  SectionGroupEnum,
  SectionTypeEnum,
  SectionTypeRefSchema,
  facetsFlag,
  int,
  named,
} from './common.ts';

export const ListSectionsInput = z.object({
  type: SectionTypeEnum.optional(),
  group: SectionGroupEnum.optional(),
  page_type: PageTypeEnum.optional(),
  device: DeviceEnum.optional(),
  theme: z.string().optional().describe('Theme slug.'),
  app: z.string().optional().describe('App slug.'),
  store: z.string().optional().describe('Store domain.'),
  category: z.string().optional().describe('Store category (industry) slug.'),
  ids: z
    .array(int().positive())
    .max(60)
    .optional()
    .describe('Only these sections, comma-separated in a query string (a saved or shared list).'),
  sort: z
    .enum(['id', 'mixed'])
    .default('id')
    .describe(
      "'id': ingest order (a page's sections stay together). 'mixed': stable shuffle that interleaves stores — the library's browsing order.",
    ),
  cursor: z.string().optional(),
  limit: int().min(1).max(60).default(24),
  facets: facetsFlag('every facet list comes back empty, and section_type null'),
  one_per_store: z
    .boolean()
    .optional()
    .describe(
      'With `device`: at most one section per store and type. Lists without a device are always like that.',
    ),
});

/** Sort shared by the section lists. */
const SectionSortEnum = ListSectionsInput.shape.sort;

export const ListSectionsByAppsInput = z.object({
  apps: z
    .array(z.string().min(1))
    .min(1)
    .max(50)
    .describe('App slugs (aliases resolve), comma-separated in a query string. Up to 50.'),
  type: SectionTypeEnum.optional(),
  group: SectionGroupEnum.optional(),
  page_type: PageTypeEnum.optional(),
  device: DeviceEnum.optional(),
  sort: SectionSortEnum,
  per_app: int().min(1).max(24).default(6).describe('Sections per app.'),
});

export const ListSectionsByAppsOutput = z.object({
  items: z
    .array(
      z.object({
        app_slug: z.string().describe('The slug as requested (an alias stays an alias).'),
        total: int().describe("The app's sections matching the filters (listSections total)."),
        sections: z
          .array(SectionCardSchema)
          .describe(
            'The first per_app of them: the same items, in the same order, as listSections with app=<slug> and the same filters, sort and limit=per_app.',
          ),
      }),
    )
    .describe('One entry per known app, in request order. Unknown slugs are left out.'),
});

export const SectionTypeInfoSchema = named(
  'SectionTypeInfo',
  z.object({
    slug: SectionTypeEnum,
    name: z.string(),
    description: z.string(),
    group: z.object({ slug: SectionGroupEnum, name: z.string() }),
    href: z.string(),
    count: int().describe('Current sections of this type on active stores.'),
    stores: int().describe(
      'Distinct active stores with at least one section of this type: the number of examples listSections has for it.',
    ),
    themes: int().describe('Distinct themes those sections were seen on.'),
    pages: z.array(PageTypeEnum).describe('Page types where it usually appears.'),
    app_categories: z.array(z.string()).describe('App categories that render this section.'),
    preview: SectionCardSchema.nullable(),
    examples: z
      .array(SectionCardSchema)
      .optional()
      .describe('Up to `examples` captured sections, one per store (listSectionTypes only).'),
  }),
);

export const ListSectionsOutput = z.object({
  items: z.array(SectionCardSchema),
  facets: z.object({
    types: z.array(FacetSchema),
    groups: z.array(FacetSchema),
    page_types: z.array(FacetSchema),
    devices: z.array(FacetSchema),
    themes: z.array(FacetSchema),
    apps: z.array(FacetSchema),
    categories: z.array(FacetSchema).optional().describe('Industries of the stores.'),
  }),
  section_type: SectionTypeInfoSchema.nullable().describe('Set when filtering by one type.'),
});

export const ListSectionTypesInput = z.object({
  examples: int()
    .min(0)
    .max(12)
    .default(0)
    .describe('Also return this many captured examples of each type, one per store.'),
});

export const GetSectionTypeInput = z.object({ type: SectionTypeEnum });

const QuartilesSchema = z.object({ p25: int(), p50: int(), p75: int() });

export const SectionTypeDetailSchema = named(
  'SectionTypeDetail',
  z.object({
    section_type: SectionTypeInfoSchema,
    devices: z
      .array(
        z.object({
          device: DeviceEnum,
          count: int(),
          height: QuartilesSchema.describe('Heights in CSS px: a quarter, half, three quarters.'),
        }),
      )
      .describe('How tall the captured sections are, per device.'),
    pages: z
      .array(
        z.object({
          page_type: PageTypeEnum,
          captured: int().describe('Captured desktop pages of this type.'),
          with_section: int().describe('How many of them have at least one of these sections.'),
          position: int().describe('Median place from the top of the page (1 = first).'),
          of: int().describe('Median number of sections on those pages.'),
        }),
      )
      .describe('Where it sits, most common page first (desktop captures).'),
    before: z
      .array(z.object({ type: SectionTypeRefSchema, count: int() }))
      .describe('The sections most often right above it (desktop captures).'),
    after: z
      .array(z.object({ type: SectionTypeRefSchema, count: int() }))
      .describe('The sections most often right below it (desktop captures).'),
  }),
  'What our captures show about one section type: height, place on the page and neighbors.',
);

export const ListSectionTypesOutput = z.object({
  items: z.array(SectionTypeInfoSchema),
  groups: z.array(z.object({ slug: SectionGroupEnum, name: z.string(), count: int() })),
});

export const GetSectionInput = z.object({ id: int().positive() });

const SectionLinkSchema = z.object({ id: int(), href: z.string() });

export const SectionDetailSchema = named(
  'SectionDetail',
  z.object({
    section: SectionCardSchema,
    screenshot: ScreenshotDetailSchema,
    more_like_this: z.array(SectionCardSchema),
    in_type: z
      .object({
        position: int().describe(
          "1-based position among current sections of this type, in library ('mixed') order.",
        ),
        total: int(),
        prev: SectionLinkSchema.nullable(),
        next: SectionLinkSchema.nullable(),
      })
      .describe('Where this section sits in its type (library order), with prev/next links.'),
  }),
);

export const GetScreenshotInput = z.object({ id: int().positive() });

export type ListSectionsInput = z.input<typeof ListSectionsInput>;
export type ListSectionsByAppsInput = z.input<typeof ListSectionsByAppsInput>;
export type ListSectionsByAppsOutput = z.infer<typeof ListSectionsByAppsOutput>;
export type SectionTypeInfo = z.infer<typeof SectionTypeInfoSchema>;
export type SectionTypeDetail = z.infer<typeof SectionTypeDetailSchema>;
export type ListSectionsOutput = z.infer<typeof ListSectionsOutput>;
export type ListSectionTypesOutput = z.infer<typeof ListSectionTypesOutput>;
export type SectionDetail = z.infer<typeof SectionDetailSchema>;
