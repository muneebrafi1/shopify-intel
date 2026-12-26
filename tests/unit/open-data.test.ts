import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finding } from '../../src/server/open-data/findings.ts';
import { csvCell, fileName, toCsv, toJson } from '../../src/server/open-data/format.ts';
import { DATA_CALLS } from '../../src/server/open-data/inputs.ts';
import {
  TABLE_SLUGS,
  buildTables,
  isTableSlug,
  type Table,
} from '../../src/server/open-data/tables.ts';
import { CURATED, DETECTIONS, appStores, themeStores } from './helpers/counts.ts';
import { setup } from './helpers/db.ts';

const ORIGIN = 'https://site.test';

describe('files', () => {
  it('writes CSV that a spreadsheet reads as text and numbers', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a, "b"')).toBe('"a, ""b"""');
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('@import')).toBe("'@import");
    expect(csvCell(3.4)).toBe('3.4');
    expect(csvCell(null)).toBe('');
  });
});

describe('tables on /data', () => {
  const { db, api: client } = setup();
  let tables: Table[] = [];
  const asked: string[] = [];
  beforeAll(async () => {
    // The seed plans its pages; the section table needs captured ones.
    await db.run("UPDATE screenshots SET is_placeholder = 0, captured_at = '2026-11-25T10:00:00Z'");
    const api = new Proxy(client, {
      get(target, name) {
        const call = Reflect.get(target, name) as (input?: unknown) => unknown;
        return (input: unknown = {}) => {
          asked.push(`${String(name)} ${JSON.stringify(input)}`);
          return call(input);
        };
      },
    });
    tables = await buildTables(api, ORIGIN);
  });
  afterAll(() => db.close());
  const get = (slug: string) => tables.find((t) => t.slug === slug)!;

  it('builds every table from answers that are stored ahead of time', () => {
    expect(tables.map((t) => t.slug)).toEqual([...TABLE_SLUGS]);
    expect(new Set(asked).size).toBe(asked.length);
    const stored = DATA_CALLS.map(([method, input]) => `${method} ${JSON.stringify(input)}`);
    expect(stored).toEqual(expect.arrayContaining(asked));
    expect(isTableSlug('theme-use')).toBe(true);
    expect(isTableSlug('toString')).toBe(false);
  });

  it('counts what the scan found', () => {
    const dawn = get('theme-use').rows.find((r) => r.theme === 'Dawn')!;
    expect(dawn).toMatchObject({ stores: themeStores('Dawn'), stores_checked: CURATED });
    expect(dawn.share_percent).toBeCloseTo((themeStores('Dawn') / CURATED) * 100, 1);
    const klaviyo = get('app-use-by-job').rows.find((r) => r.app === 'Klaviyo')!;
    expect(klaviyo.stores).toBe(appStores('klaviyo'));
    const [all, ...industries] = get('stores-by-industry').rows;
    expect(all!.stores_checked).toBe(CURATED);
    expect(industries.reduce((n, r) => n + Number(r.stores_checked), 0)).toBeLessThanOrEqual(
      CURATED,
    );
  });

  it('never names a store', () => {
    const text = tables.map(toCsv).join('\n').toLowerCase();
    for (const { domain } of DETECTIONS) expect(text.includes(`/stores/${domain}`)).toBe(false);
  });

  it('gives files with the same rows and the notes that belong to them', () => {
    for (const t of tables) {
      const lines = toCsv(t).trimEnd().split('\r\n');
      expect(lines).toHaveLength(t.rows.length + 1);
      expect(lines[0]).toBe(t.columns.map((c) => c.key).join(','));
      const json = JSON.parse(toJson(t, ORIGIN)) as Record<string, unknown> & { rows: object[] };
      expect(json.rows).toHaveLength(t.rows.length);
      expect(Object.keys(json.rows[0]!)).toEqual(t.columns.map((c) => c.key));
      expect(json.terms).toBe(`${ORIGIN}/terms#reusing-data`);
      expect(json.limits).toContain('not shares of all Shopify stores');
      expect(fileName(t, 'csv')).toMatch(/^[a-z0-9-]+-\d{4}-\d\d-\d\d\.csv$/);
      expect(t.columns.some((c) => c.key === t.subject)).toBe(true);
    }
  });

  it('heads each table with a finding its own rows show', () => {
    for (const t of tables) {
      const { title, rows } = finding(t);
      expect(title).not.toMatch(/undefined|NaN|null|Shopify/);
      expect(rows.length).toBeGreaterThan(0);
      expect(t.rows).toEqual(expect.arrayContaining([...rows]));
    }
    expect(finding({ ...get('theme-use'), rows: [] }).title).toBe('Theme use');
  });
});
