/**
 * What the developers page says about each API endpoint, read from the registry the router uses:
 * a new endpoint, parameter or description shows up here without an edit. Only the example
 * requests are written by hand (or taken from live data, see `Examples`).
 */
import { z } from 'zod';
import { pathParams, type EndpointDef } from '~/server/api/v1/define';
import { endpointList } from '~/server/api/v1/registry';

export interface ParamDoc {
  name: string;
  /** "text", "number", "true or false", "one of: free, paid". */
  type: string;
  where: 'path' | 'query' | 'body';
  required: boolean;
  description: string | null;
  fallback: string | null;
}
export interface EndpointDoc {
  id: string;
  method: string;
  path: string;
  summary: string;
  description: string | null;
  params: ParamDoc[];
}
export interface EndpointGroup {
  tag: string;
  id: string;
  note: string;
  items: EndpointDoc[];
}

const GROUPS: [tag: string, note: string][] = [
  ['Stores', 'What a store runs, and what whole industries run.'],
  ['Themes', 'Price, features and the stores on each theme.'],
  ['Apps', 'App Store facts, who runs an app, and what does the same job.'],
  ['Sections', 'Real page sections with their captures, by type, page, theme or app.'],
  ['Teardowns', 'Articles that take one store apart.'],
  ['Compare', 'Two apps or themes side by side, and alternatives.'],
  ['Search', 'One query across everything.'],
  ['Meta', 'Dates, sources and totals.'],
  ['Removal', 'For store owners who want their store taken down.'],
];

type JsonSchema = {
  type?: string | string[];
  enum?: unknown[];
  anyOf?: JsonSchema[];
  items?: JsonSchema;
  description?: string;
  default?: unknown;
  properties?: Record<string, JsonSchema>;
  required?: string[];
};

/** Long lists (31 section types) are in the OpenAPI document; the page names the first few. */
const MAX_CHOICES = 6;
const choices = (values: unknown[]) => {
  const words = values.map(String);
  const shown = words.slice(0, MAX_CHOICES).join(', ');
  return words.length > MAX_CHOICES ? `${shown} and ${words.length - MAX_CHOICES} more` : shown;
};
function typeOf(s: JsonSchema): string {
  if (s.enum) return `one of: ${choices(s.enum)}`;
  if (s.anyOf) return typeOf(s.anyOf[0] ?? {});
  if (s.type === 'array') {
    const item = s.items?.enum ? `any of: ${choices(s.items.enum)}` : '';
    return item || 'list, comma-separated';
  }
  if (s.type === 'integer' || s.type === 'number') return 'number';
  if (s.type === 'boolean') return 'true or false';
  return 'text';
}

function describe(def: EndpointDef): EndpointDoc {
  const schema = z.toJSONSchema(def.input, { io: 'input', unrepresentable: 'any' }) as JsonSchema;
  const inPath = new Set(pathParams(def.path));
  const required = new Set(schema.required ?? []);
  return {
    id: def.id,
    method: def.method,
    path: def.path,
    summary: def.summary,
    description: def.description ?? null,
    params: Object.entries(schema.properties ?? {})
      // The honeypot field exists to catch bots; nobody should be told to fill it.
      .filter(([name]) => !(def.method === 'POST' && name === 'website'))
      .map(([name, s]) => ({
        name,
        type: typeOf(s),
        where: inPath.has(name) ? 'path' : def.method === 'GET' ? 'query' : 'body',
        required: inPath.has(name) || required.has(name),
        description: s.description ?? null,
        fallback: s.default === undefined ? null : String(s.default),
      })),
  };
}

let memo: EndpointGroup[] | null = null;
export function endpointGroups(): EndpointGroup[] {
  memo ??= GROUPS.map(([tag, note]) => ({
    tag,
    id: `api-${tag.toLowerCase()}`,
    note,
    items: endpointList
      .filter((e) => (e.tags[0] ?? 'Meta') === tag && e.id !== 'index')
      .map(describe),
  })).filter((g) => g.items.length > 0);
  return memo;
}

/** Ids that exist right now, for the example requests. */
export interface Examples {
  section: number;
  screenshot: number;
  pair: string;
}

export function examplePath(id: string, path: string, ex: Examples): string {
  const byId: Record<string, string> = {
    search: '/search?q=prestige',
    listStores: '/stores?theme=prestige&app=klaviyo&limit=12',
    getStore: '/stores/youngla.com',
    getInsights: '/insights?category=jewelry',
    getPageAnatomy: '/page-anatomy?page_type=product',
    listThemes: '/themes?price=free',
    getTheme: '/themes/prestige',
    listThemeStores: '/themes/prestige/stores',
    listApps: '/apps?category=reviews&sort=rating',
    getAppCategory: '/app-categories/reviews',
    getApp: '/apps/judgeme',
    getAppUsage: '/apps/klaviyo/usage',
    listAppStores: '/apps/judgeme/stores',
    listSections: '/sections?type=hero&page_type=home&device=mobile',
    listSectionsByApps: '/sections-by-app?apps=judgeme,loox',
    getSectionType: '/section-types/hero',
    getSection: `/sections/${ex.section}`,
    getScreenshot: `/screenshots/${ex.screenshot}`,
    getTeardown: '/teardowns/youngla',
    getComparison: `/compare/${ex.pair}`,
    getAlternatives: '/alternatives/klaviyo',
  };
  return byId[id] ?? path;
}
