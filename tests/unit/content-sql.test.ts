import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildContentSql } from '../../scripts/ops/content-sql.ts';
import type { NodeDb } from '../../src/server/db/node-sqlite.ts';
import { createApiClient } from '../../src/server/api/v1/client.ts';
import { ROOT, seededDb, testDeps } from './helpers/db.ts';

/** What the deploy workflow does to a live database that still has last month's texts. */
describe('content update for an existing database', () => {
  let db: NodeDb;
  const count = async (sql: string) => (await db.first<{ n: number }>(sql))?.n;
  const snapshot = () =>
    db.all(`SELECT 'note' AS kind, n.title, n.body, n.screenshot_id, n.section_id FROM teardown_notes n
      UNION ALL SELECT 'pair', slug, reason, a_id, b_id FROM comparisons ORDER BY 1, 2, 3`);
  let want: unknown;

  beforeAll(async () => {
    db = seededDb();
    want = await snapshot();
    db.raw.exec(`
      UPDATE apps SET short_name = name;
      DELETE FROM comparisons WHERE slug = 'klaviyo-vs-omnisend';
      INSERT INTO comparisons (id, kind, a_id, b_id, slug, reason, position, created_at)
        SELECT 9999, 'app', a.id, b.id, 'old-pair', 'category-top', 0, '' FROM apps a, apps b
        WHERE a.slug = 'loox' AND b.slug = 'klaviyo';
      UPDATE teardowns SET title = 'Old title', body_md = 'Old text';
      UPDATE teardowns SET published_at = NULL WHERE slug = 'fishwife';
      DELETE FROM teardown_notes WHERE n > 2;
      DELETE FROM search_index WHERE kind = 'app';
      UPDATE meta SET value = 'old' WHERE key = 'data_version';
    `);
    db.raw.exec(buildContentSql(ROOT));
  }, 60_000);
  afterAll(() => db.close());

  it('brings names, comparisons and teardowns up to date', async () => {
    expect(await snapshot()).toEqual(want);
    expect(await count(`SELECT COUNT(*) AS n FROM teardowns WHERE title = 'Old title'`)).toBe(0);
    const api = createApiClient(testDeps(db));
    expect((await api.getComparison({ pair: 'klaviyo-vs-omnisend' })).data.title).toBe(
      'Klaviyo vs Omnisend',
    );
    const { data } = await api.search({ q: 'userway' });
    expect(JSON.stringify(data)).toContain('/apps/userway-accessibility');
  });

  it('keeps a teardown hidden that an admin took down', async () => {
    const row = await db.first<{ title: string; published_at: string | null }>(
      "SELECT title, published_at FROM teardowns WHERE slug = 'fishwife'",
    );
    expect(row?.published_at).toBeNull();
    expect(row?.title).not.toBe('Old title');
  });

  it('brings a store back once quality.json stops hiding it, but never one that asked to go', async () => {
    const [ours, theirs, admins] = (
      await db.all<{ domain: string }>(
        "SELECT domain FROM stores WHERE status = 'active' AND is_curated = 1 ORDER BY id LIMIT 3",
      )
    ).map((r) => r.domain);
    const { value } = (await db.first<{ value: string }>(
      "SELECT value FROM meta WHERE key = 'quality_hidden'",
    ))!;
    const before = JSON.stringify([...(JSON.parse(value) as string[]), ours, theirs]);
    db.raw.exec(`
      UPDATE stores SET status = 'hidden' WHERE domain IN ('${ours}', '${admins}');
      UPDATE stores SET status = 'opted_out', opted_out_at = '2026-12-01' WHERE domain = '${theirs}';
      UPDATE meta SET value = '${before}' WHERE key = 'quality_hidden';
    `);
    db.raw.exec(buildContentSql(ROOT));
    const status = async (domain: string) =>
      (await db.first<{ status: string }>(`SELECT status FROM stores WHERE domain = '${domain}'`))
        ?.status;
    expect(await status(ours!)).toBe('active');
    expect(await status(theirs!)).toBe('opted_out');
    expect(await status(admins!)).toBe('hidden');
    db.raw.exec(`UPDATE stores SET status = 'active', opted_out_at = NULL
      WHERE domain IN ('${theirs}', '${admins}')`);
  }, 60_000);

  it('gives the data a new version', async () => {
    const version = await db.first<{ value: string }>(
      `SELECT value FROM meta WHERE key = 'data_version'`,
    );
    expect(version?.value).toMatch(/^[0-9a-f]{12}$/);
  });

  it('changes nothing the second time and leaves scans alone', async () => {
    const scans = await count('SELECT COUNT(*) AS n FROM store_apps');
    db.raw.exec(buildContentSql(ROOT));
    expect(await snapshot()).toEqual(want);
    expect(await count('SELECT COUNT(*) AS n FROM store_apps')).toBe(scans);
  }, 60_000);
});
