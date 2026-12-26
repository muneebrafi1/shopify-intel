import { z } from 'zod';
import {
  AppRefSchema,
  CategoryRefSchema,
  ComparisonLinkSchema,
  CtaSchema,
  FacetSchema,
  PageTypeEnum,
  PriceSchema,
  ScreenshotThumbSchema,
  SectionCardSchema,
  SectionTypeRefSchema,
  StoreRefSchema,
  ThemeRefSchema,
  UsageStatSchema,
  facetsFlag,
  int,
  named,
  pagedList,
} from './common.ts';

export const PriceBandEnum = z.enum(['free', 'under-300', '300-399', '400-plus']);

export const ListThemesInput = z.object({
  price: z.enum(['free', 'paid']).optional(),
  price_band: PriceBandEnum.optional(),
  max_price: int()
    .min(0)
    .max(10000)
    .optional()
    .describe('Whole US dollars: themes that cost this or less, free ones included.'),
  vendor: z.string().optional().describe('Vendor slug.'),
  q: z.string().max(100).optional(),
  slugs: z
    .array(z.string().min(1))
    .max(100)
    .optional()
    .describe('Only these themes: slugs, comma-separated in a query string (up to 100).'),
  category: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{0,60}$/)
    .optional()
    .describe(
      'Store industry slug, e.g. jewelry (see getInsights.industries). sort=usage then ranks by use among those stores, and each item carries `evidence` from them.',
    ),
  evidence: z
    .boolean()
    .default(false)
    .describe(
      'true = add `evidence` to each item: real stores with captures, the apps they add and the published feature list. Always on with `category`.',
    ),
  sort: z.enum(['usage', 'name', 'price']).default('usage'),
  cursor: z.string().optional(),
  limit: int().min(1).max(100).default(48),
  facets: facetsFlag('vendors and price_bands come back empty'),
});

export const VendorSchema = z.object({ name: z.string(), slug: z.string(), href: z.string() });

export const ThemeIndustrySchema = named(
  'ThemeIndustry',
  z.object({
    slug: z.string(),
    name: z.string(),
    href: z.string(),
    stores: int().describe('Hand-picked stores in this industry on the theme.'),
    of: int().describe('Hand-picked stores in this industry.'),
    share: z.number().describe('stores / of, 0..1.'),
    overall_share: z
      .number()
      .describe('Share of every hand-picked store on the theme, for comparison.'),
  }),
);

export const ThemeExampleSchema = named(
  'ThemeExample',
  z.object({
    store: StoreRefSchema,
    category: CategoryRefSchema.nullable(),
    version: z.string().nullable(),
    app_count: int(),
    desktop: ScreenshotThumbSchema.nullable().describe('Home page.'),
    mobile: ScreenshotThumbSchema.nullable().describe('Home page.'),
  }),
);

export const ThemeEvidenceSchema = named(
  'ThemeEvidence',
  z.object({
    category: CategoryRefSchema.nullable().describe('Set when `category` was given.'),
    stores: int().describe('Hand-picked stores on the theme (in the category when given).'),
    of: int().describe('Hand-picked stores looked at (in the category when given).'),
    share: z.number(),
    overall_share: z.number(),
    latest_version: z.string().nullable().describe('Newest version seen on those stores.'),
    examples: z
      .array(ThemeExampleSchema)
      .describe('With a category: its stores on the theme, up to 6. Without: one per industry.'),
    top_apps: z
      .array(z.object({ app: AppRefSchema, stores: int() }))
      .describe('Apps most used by those stores.'),
    features: z.array(z.string()).describe('As published on the Theme Store page.'),
  }),
);

export const ThemeListItemSchema = named(
  'ThemeListItem',
  ThemeRefSchema.extend({
    vendor_info: VendorSchema.nullable(),
    price: PriceSchema,
    marketplace: z.string().nullable(),
    theme_store_id: int().nullable(),
    usage: UsageStatSchema,
    curated_store_count: int(),
    previews: z
      .array(ScreenshotThumbSchema)
      .describe('Up to 3 home-page desktop shots of curated stores using the theme.'),
    cta: CtaSchema.nullable(),
    industries: z
      .array(ThemeIndustrySchema)
      .describe('Industries of the hand-picked stores on the theme, most stores first.'),
    reviews: z
      .object({ positive_pct: int(), count: int(), checked_at: z.string() })
      .nullable()
      .describe('Review summary on the theme’s Theme Store page, read on checked_at.'),
    evidence: ThemeEvidenceSchema.optional().describe('Only with `category` or evidence=true.'),
  }),
);

export const ListThemesOutput = z.object({
  items: z.array(ThemeListItemSchema),
  facets: z.object({ vendors: z.array(FacetSchema), price_bands: z.array(FacetSchema) }),
});

export const GetThemeInput = z.object({
  slug: z.string(),
  stores_limit: int().min(0).max(60).default(24),
});

export const ListThemeStoresInput = z.object({
  slug: z.string(),
  cursor: z.string().optional(),
  limit: int().min(1).max(100).default(48),
});

export const ThemeStoreRowSchema = named(
  'ThemeStoreRow',
  z.object({
    store: StoreRefSchema,
    version: z.string().nullable(),
    app_count: int(),
    is_captured: z.boolean(),
    has_capture_plan: z.boolean(),
  }),
);

export const CuratedStoreShotsSchema = named(
  'CuratedStoreShots',
  z.object({
    store: StoreRefSchema,
    version: z.string().nullable(),
    category: CategoryRefSchema.nullable(),
    app_count: int(),
    pages: z.array(
      z.object({
        page_type: PageTypeEnum,
        desktop: ScreenshotThumbSchema.nullable(),
        mobile: ScreenshotThumbSchema.nullable(),
      }),
    ),
  }),
);

export const ThemeDetailSchema = named(
  'ThemeDetail',
  z.object({
    theme: ThemeListItemSchema,
    official_url: z.string().nullable(),
    versions: z.array(z.object({ version: z.string().nullable(), stores: int() })),
    curated_stores: z.array(CuratedStoreShotsSchema),
    stores: pagedList(ThemeStoreRowSchema),
    top_apps: z
      .array(z.object({ app: AppRefSchema, stores: int(), share: z.number() }))
      .describe('Apps most used by stores on this theme; share = of the theme’s stores.'),
    app_jobs: z
      .array(
        z.object({
          category: CategoryRefSchema.describe('The job: an app category such as Reviews.'),
          stores: int().describe('Stores on the theme running at least one app for this job.'),
          share: z.number(),
          overall_share: z.number().describe('The same share across every scanned store.'),
          apps: z.array(z.object({ app: AppRefSchema, stores: int() })).describe('Top 3.'),
        }),
      )
      .describe('What stores on the theme add with apps, by job, most common first.'),
    apps_per_store: z.object({ median: z.number(), overall_median: z.number() }),
    sections: z.object({
      total: int(),
      by_type: z.array(z.object({ type: SectionTypeRefSchema, count: int() })),
      items: z.array(SectionCardSchema),
    }),
    similar: z.array(
      z.object({
        theme: ThemeListItemSchema,
        reasons: z.array(z.enum(['same-vendor', 'similar-price', 'shared-apps'])),
        score: z.number(),
      }),
    ),
    presets: z.array(z.object({ slug: z.string(), name: z.string() })),
    theme_store: z
      .object({
        url: z.string(),
        version: z.string().nullable(),
        review_positive_pct: int().nullable(),
        review_count: int().nullable(),
        checked_at: z.string(),
        features: z.array(z.object({ group: z.string(), items: z.array(z.string()) })),
      })
      .nullable()
      .describe(
        'As published on the theme’s Shopify Theme Store page (url), read on checked_at. Null when not read.',
      ),
    feature_gap: z
      .object({
        theme: ThemeRefSchema,
        price: PriceSchema,
        only_here: z.array(z.string()),
        only_there: z.array(z.string()),
      })
      .nullable()
      .describe(
        'Published features compared with the most used free theme (for a free theme: the most used paid one).',
      ),
    tags: z.object({ style: z.array(z.string()), industry: z.array(z.string()) }),
    comparisons: z.array(ComparisonLinkSchema),
  }),
);

export type ListThemesInput = z.input<typeof ListThemesInput>;
export type ThemeListItem = z.infer<typeof ThemeListItemSchema>;
export type ListThemesOutput = z.infer<typeof ListThemesOutput>;
export type ThemeIndustry = z.infer<typeof ThemeIndustrySchema>;
export type ThemeEvidence = z.infer<typeof ThemeEvidenceSchema>;
export type ThemeExample = z.infer<typeof ThemeExampleSchema>;
export type ThemeStoreRow = z.infer<typeof ThemeStoreRowSchema>;
export type CuratedStoreShots = z.infer<typeof CuratedStoreShotsSchema>;
export type ThemeDetail = z.infer<typeof ThemeDetailSchema>;
export type PriceBand = z.infer<typeof PriceBandEnum>;
