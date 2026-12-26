/// <reference types="node" />
/**
 * Typed, validated loading of the seed inputs in data/seed and data/curation.
 * Validation catches shape drift in exports early (the seed is the contract with the crawler).
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

const nullableString = z.string().nullable();

const AffiliateRef = z.object({ url: z.string(), program: z.string().optional() }).nullable();

const PlanInput = z.object({
  name: z.string(),
  price: z.string(),
  period: z.string().nullable().optional(),
  trial_days: z.number().nullable().optional(),
  features: z.array(z.string()).nullable().optional(),
});

export const AppInput = z.object({
  slug: z.string(),
  app_store_handle: nullableString,
  name: z.string(),
  developer: nullableString,
  category: z.string(),
  tagline: nullableString,
  rating: z.number().nullable(),
  reviews: z.number().nullable(),
  icon_url: nullableString,
  app_store_url: nullableString,
  launched: nullableString.optional(),
  built_for_shopify: z.boolean().nullable().optional(),
  app_store_category: nullableString.optional(),
  plans: z.array(PlanInput).nullable().optional(),
  free_plan: z.boolean().nullable().optional(),
  from_price: z.number().nullable().optional(),
  trial_days: z.number().nullable().optional(),
  features: z.array(z.string()).nullable().optional(),
  works_with: z.array(z.string()).nullable().optional(),
  languages: z.array(z.string()).nullable().optional(),
  app_store_checked_on: nullableString.optional(),
  scan: z.object({
    stores: z.number(),
    pct_of_scanned: z.number().optional(),
    co_installed: z.array(z.string()).optional(),
  }),
  affiliate: AffiliateRef,
});
export type AppInput = z.infer<typeof AppInput>;

export const ThemeInput = z.object({
  slug: z.string(),
  name: z.string(),
  vendor: nullableString,
  theme_store_id: z.number().nullable(),
  price: nullableString,
  marketplace: nullableString,
  official_url: nullableString,
  affiliate: AffiliateRef,
  scan: z.object({ stores: z.number() }),
});
export type ThemeInput = z.infer<typeof ThemeInput>;

export const CuratedStoreInput = z.object({
  domain: z.string(),
  url: nullableString,
  theme: z
    .object({
      slug: nullableString,
      name: nullableString,
      version: nullableString,
      raw_name: nullableString,
    })
    .nullable(),
  apps: z.array(z.object({ slug: z.string(), confidence: z.number().nullable() })),
  pixels: z.array(z.string()).nullable(),
  currency: nullableString,
  tranco_rank: z.number().nullable(),
  detected_at: z.string(),
  source: z.string(),
});
export type CuratedStoreInput = z.infer<typeof CuratedStoreInput>;

export const DetectionInput = z.object({
  domain: z.string(),
  theme: nullableString,
  theme_custom: z.boolean(),
  apps: z.array(z.string()),
  currency: nullableString,
  detected_at: z.string(),
});
export type DetectionInput = z.infer<typeof DetectionInput>;

export const AffiliateProgramInput = z.object({
  program: z.string(),
  network: nullableString,
  status: z.string(),
});
export type AffiliateProgramInput = z.infer<typeof AffiliateProgramInput>;

export const AffiliateLinkInput = z.object({
  target_type: z.enum(['app', 'theme', 'vendor']),
  target_slug: z.string().optional(),
  target_name: z.string().optional(),
  url: z.url(),
  program: nullableString,
});
export type AffiliateLinkInput = z.infer<typeof AffiliateLinkInput>;

export const StoreCurationInput = z.object({
  _note: z.string(),
  stores: z.array(
    z.object({
      domain: z.string(),
      name: nullableString,
      category: nullableString,
      country: z
        .string()
        .regex(/^[A-Z]{2}$/)
        .nullable(),
    }),
  ),
});
export type StoreCurationInput = z.infer<typeof StoreCurationInput>;

export const AppCurationInput = z.object({
  _note: z.string(),
  short_names: z.record(z.string(), z.string().min(2)),
  /** Detection slug → slug of the app it really is, when one product was found under two names. */
  same_app: z.record(z.string(), z.string().min(2)).default({}),
  /** Category names folded into another one: { "Social & Video": "Video & UGC" }. */
  merge_categories: z.record(z.string(), z.string().min(2)).default({}),
  /** App slug → the job it really does, when the export filed it under the wrong one. */
  categories: z.record(z.string(), z.string().min(2)).default({}),
});
export type AppCurationInput = z.infer<typeof AppCurationInput>;

/** data/curation/comparisons.json: app pairs people really weigh up, and pairs not worth a page. */
export const ComparisonCurationInput = z.object({
  _note: z.string(),
  pairs: z.array(z.tuple([z.string().min(1), z.string().min(1)])),
  skip: z.array(z.tuple([z.string().min(1), z.string().min(1)])),
});
export type ComparisonCurationInput = z.infer<typeof ComparisonCurationInput>;

/**
 * data/curation/overrides.json: corrections applied on top of the raw exports (which are
 * re-exported and never edited by hand). Optional; a missing file means no overrides.
 */
export const OverridesInput = z.object({
  _note: z.string(),
  unmatchDetectionSlugs: z
    .array(z.object({ slug: z.string().min(1), reason: z.string().min(3) }))
    .default([]),
  dropAffiliateLinks: z
    .array(
      z.object({
        target_type: z.enum(['app', 'theme', 'vendor']),
        target_slug: z.string().min(1),
        reason: z.string().min(3),
      }),
    )
    .default([]),
});
export type OverridesInput = z.infer<typeof OverridesInput>;

/** data/curation/theme-store.json, written by scripts/crawl/theme-store.ts. Optional. */
export const ThemeStoreInput = z.object({
  _note: z.string(),
  themes: z.record(
    z.string(),
    z.object({
      url: z.url(),
      checked_at: z.string(),
      presets: z.array(z.string().min(1)),
      features: z.array(z.object({ group: z.string().min(1), items: z.array(z.string().min(1)) })),
      version: z.string().nullable(),
      reviews: z.object({ positive_pct: z.number(), count: z.number() }).nullable(),
    }),
  ),
});
export type ThemeStoreInput = z.infer<typeof ThemeStoreInput>;

const NO_OVERRIDES: OverridesInput = {
  _note: 'none',
  unmatchDetectionSlugs: [],
  dropAffiliateLinks: [],
};

export interface TeardownFile {
  file: string;
  source: string;
}

export interface SeedInputs {
  apps: AppInput[];
  appsExtra: AppInput[];
  /** Detected apps with a full listing from StorePeek's App Store crawl (seed:import-apps). */
  appsStorePeek: AppInput[];
  themes: ThemeInput[];
  curatedStores: CuratedStoreInput[];
  detections: DetectionInput[];
  /** Leading detections that come from the 930 scan; the rest were found by our own crawl. */
  baseDetectionCount?: number;
  programs: AffiliateProgramInput[];
  links: AffiliateLinkInput[];
  categories: string[];
  storeCuration: StoreCurationInput;
  appCuration: AppCurationInput;
  comparisonCuration: ComparisonCurationInput;
  /** A store's second address → the one we keep (data/curation/store-aliases.json). */
  storeAliases: Record<string, string>;
  /** Stores and single captures taken off the site, with the reason (data/curation/quality.json). */
  quality: { hidden: Record<string, string>; captures: Record<string, string>; best: string[] };
  /** Brand names for stores whose page title is not their name (data/curation/store-names.json). */
  storeNames: Record<string, string>;
  overrides: OverridesInput;
  themeStore: ThemeStoreInput;
  teardowns: TeardownFile[];
  /** Raw bytes of every input, for the data_version hash. */
  /** Mirrored app icons (scripts/icons/fetch.ts): slug → original listing URL and R2 key. */
  appIcons: Record<string, { url: string; key: string }>;
  rawFiles: Array<{ name: string; content: string }>;
}

export function loadSeedInputs(root: string): SeedInputs {
  const rawFiles: SeedInputs['rawFiles'] = [];
  const read = (rel: string): string => {
    const content = readFileSync(join(root, rel), 'utf8');
    rawFiles.push({ name: rel, content });
    return content;
  };
  const json = <T>(rel: string, schema: z.ZodType<T>): T => {
    const parsed = schema.safeParse(JSON.parse(read(rel)));
    if (!parsed.success) {
      throw new Error(`Invalid seed input ${rel}:\n${z.prettifyError(parsed.error)}`);
    }
    return parsed.data;
  };

  const teardownDir = join(root, 'data/curation/teardowns');
  const teardowns: TeardownFile[] = existsSync(teardownDir)
    ? readdirSync(teardownDir)
        .filter((f) => f.endsWith('.md'))
        .sort()
        .map((f) => ({ file: f, source: read(`data/curation/teardowns/${f}`) }))
    : [];

  const baseDetections = json('data/seed/detections-930.json', z.array(DetectionInput));
  const extraDetections = existsSync(join(root, 'data/seed/detections-extra.json'))
    ? json('data/seed/detections-extra.json', z.array(DetectionInput))
    : [];
  return {
    apps: json('data/seed/apps.json', z.array(AppInput)),
    appsExtra: json('data/seed/apps-extra.json', z.array(AppInput)),
    appsStorePeek: existsSync(join(root, 'data/seed/apps-storepeek.json'))
      ? json('data/seed/apps-storepeek.json', z.array(AppInput))
      : [],
    themes: json('data/seed/themes.json', z.array(ThemeInput)),
    curatedStores: json('data/seed/stores.json', z.array(CuratedStoreInput)),
    // The 930-store scan, plus curated stores found later by our own crawl (domains outside the
    // scan, e.g. design-award picks), exported by scripts/curation/export_extra_detections.py.
    detections: [...baseDetections, ...extraDetections],
    /** How many leading detections come from the 930 scan (the export's numbers cover only those). */
    baseDetectionCount: baseDetections.length,
    programs: json('data/seed/affiliate-programs.json', z.array(AffiliateProgramInput)),
    links: json('data/seed/affiliate-links.json', z.array(AffiliateLinkInput)),
    categories: json('data/seed/categories.json', z.array(z.string())),
    storeCuration: json('data/curation/stores.json', StoreCurationInput),
    appCuration: json('data/curation/apps.json', AppCurationInput),
    storeAliases: json(
      'data/curation/store-aliases.json',
      z.object({ _note: z.string(), aliases: z.record(z.string(), z.string()) }),
    ).aliases,
    quality: json(
      'data/curation/quality.json',
      z.object({
        _note: z.string(),
        hidden: z.record(z.string(), z.string()),
        captures: z.record(z.string(), z.string()),
        best: z.array(z.string()),
        crops: z.record(z.string(), z.number()),
        sections: z.array(z.number()),
      }),
    ),
    storeNames: json(
      'data/curation/store-names.json',
      z.object({ _note: z.string(), names: z.record(z.string(), z.string()) }),
    ).names,
    comparisonCuration: json('data/curation/comparisons.json', ComparisonCurationInput),
    overrides: existsSync(join(root, 'data/curation/overrides.json'))
      ? json('data/curation/overrides.json', OverridesInput)
      : NO_OVERRIDES,
    themeStore: existsSync(join(root, 'data/curation/theme-store.json'))
      ? json('data/curation/theme-store.json', ThemeStoreInput)
      : { _note: 'none', themes: {} },
    teardowns,
    appIcons: existsSync(join(root, 'data/curation/icons.json'))
      ? json(
          'data/curation/icons.json',
          z
            .object({ apps: z.record(z.string(), z.object({ url: z.string(), key: z.string() })) })
            .loose(),
        ).apps
      : {},
    rawFiles,
  };
}
