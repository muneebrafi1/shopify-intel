#!/usr/bin/env node
/// <reference types="node" />
/**
 * SQL that brings an existing database in line with the texts and choices kept in this repo: app
 * and job names, which stores are listed, the comparisons and the teardowns. Then it counts again
 * (use, ranks, similar stores, search index; about 60,000 rows). Store scans and captures are left
 * alone, so it is safe on a live database, needs no snapshot of it, and changes nothing when run
 * twice.
 *
 *   node scripts/ops/content-sql.ts            # writes .data/content.sql
 *   npx wrangler d1 execute DB --remote --file=.data/content.sql
 *
 * .github/workflows/deploy-preview.yml runs it on every deploy, then drops the precomputed pages and
 * builds new ones: pages keep the old texts until that has happened.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { REBUILD_DERIVED_SQL } from '../../src/server/repo/maintenance.ts';
import { buildSeedFromRoot } from '../seed/build.ts';

type Value = string | number | null;
type Row = Record<string, Value>;

const lit = (v: Value | undefined): string =>
  v === null || v === undefined
    ? 'NULL'
    : typeof v === 'number'
      ? String(v)
      : `'${v.replaceAll("'", "''")}'`;

function seededDb(root: string): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  const dir = join(root, 'migrations');
  for (const file of readdirSync(dir).sort())
    if (file.endsWith('.sql')) db.exec(readFileSync(join(dir, file), 'utf8'));
  db.exec(`BEGIN; ${buildSeedFromRoot(root).sql}; COMMIT;`);
  return db;
}

export function buildContentSql(root: string): string {
  const db = seededDb(root);
  const all = (sql: string) => db.prepare(sql).all() as Row[];
  const out: string[] = [];

  // Only hand-picked stores are listed and counted (see scripts/seed/build.ts).
  out.push("UPDATE stores SET status = 'hidden' WHERE status = 'active' AND is_curated = 0;");
  const aliases = all("SELECT domain FROM stores WHERE status = 'hidden' AND is_curated = 1");
  out.push(
    `UPDATE stores SET status = 'hidden' WHERE status = 'active' AND domain IN (${aliases.map((s) => lit(s.domain)).join(', ')});`,
  );

  for (const c of all('SELECT slug, name FROM app_categories ORDER BY slug'))
    out.push(`UPDATE app_categories SET name = ${lit(c.name)} WHERE slug = ${lit(c.slug)};`);
  for (const a of all('SELECT slug, short_name FROM apps ORDER BY slug'))
    out.push(
      `UPDATE apps SET short_name = ${lit(a.short_name)} WHERE slug = ${lit(a.slug)} AND short_name IS NOT ${lit(a.short_name)};`,
    );

  // Ids are looked up by name on the target, so a pair with an unknown side is left out.
  out.push('DELETE FROM comparisons;');
  for (const kind of ['app', 'theme'] as const)
    for (const c of all(
      `SELECT c.*, a.slug AS a_slug, b.slug AS b_slug FROM comparisons c
       JOIN ${kind}s a ON a.id = c.a_id JOIN ${kind}s b ON b.id = c.b_id
       WHERE c.kind = '${kind}' ORDER BY c.position`,
    ))
      out.push(
        `INSERT INTO comparisons (id, kind, a_id, b_id, slug, reason, position, body_md, created_at)
SELECT ${lit(c.id)}, '${kind}', a.id, b.id, ${lit(c.slug)}, ${lit(c.reason)}, ${lit(c.position)}, ${lit(c.body_md)}, ${lit(c.created_at)}
FROM ${kind}s a JOIN ${kind}s b ON b.slug = ${lit(c.b_slug)} WHERE a.slug = ${lit(c.a_slug)};`,
      );

  // Matched by slug, so ids, and the choice an admin made about publishing, stay as they are.
  const slugs = all('SELECT slug FROM teardowns').map((t) => lit(t.slug));
  out.push(
    'DELETE FROM teardown_notes;',
    `DELETE FROM teardowns WHERE slug NOT IN (${slugs.join(', ')});`,
  );
  for (const t of all(
    'SELECT t.*, s.domain FROM teardowns t JOIN stores s ON s.id = t.store_id ORDER BY t.id',
  )) {
    out.push(
      `INSERT INTO teardowns (slug, store_id, title, dek, body_md, published_at, is_sample, created_at, updated_at)
SELECT ${lit(t.slug)}, id, ${[t.title, t.dek, t.body_md, t.published_at, t.is_sample, t.created_at, t.updated_at].map(lit).join(', ')}
FROM stores WHERE domain = ${lit(t.domain)}
ON CONFLICT (slug) DO UPDATE SET store_id = excluded.store_id, title = excluded.title, dek = excluded.dek,
  body_md = excluded.body_md, is_sample = excluded.is_sample, updated_at = excluded.updated_at;`,
    );
    for (const n of all(
      `SELECT * FROM teardown_notes WHERE teardown_id = ${Number(t.id)} ORDER BY n`,
    ))
      out.push(
        `INSERT INTO teardown_notes (teardown_id, n, page_type, device, section_type, screenshot_id, title, body)
SELECT t.id, ${[n.n, n.page_type, n.device, n.section_type].map(lit).join(', ')},
  (SELECT sh.id FROM screenshots sh WHERE sh.store_id = t.store_id AND sh.page_type = ${lit(n.page_type)}
     AND sh.device = ${lit(n.device)} AND sh.is_current = 1 ORDER BY sh.is_placeholder, sh.id DESC LIMIT 1),
  ${lit(n.title)}, ${lit(n.body)}
FROM teardowns t WHERE t.slug = ${lit(t.slug)};`,
      );
  }
  // The same link ingest makes: the first section of the note's type on that capture.
  out.push(`UPDATE teardown_notes SET section_id = (SELECT s.id FROM sections s
  WHERE s.screenshot_id = teardown_notes.screenshot_id AND s.section_type = teardown_notes.section_type
  ORDER BY s.order_index LIMIT 1);`);

  const source = all("SELECT value FROM meta WHERE key = 'source_label'")[0]?.value;
  out.push(`UPDATE meta SET value = ${lit(source)} WHERE key = 'source_label';`);
  out.push(
    `UPDATE meta SET value = (SELECT substr(MAX(last_seen), 1, 10) FROM stores WHERE status = 'active') WHERE key = 'data_as_of';`,
  );
  out.push(
    `UPDATE meta SET value = (SELECT COUNT(*) FROM stores WHERE status = 'active') WHERE key = 'scanned_total';`,
  );
  out.push(...REBUILD_DERIVED_SQL.map((sql) => `${sql};`));

  const version = createHash('sha256').update(out.join('\n')).digest('hex').slice(0, 12);
  out.push(`UPDATE meta SET value = ${lit(version)} WHERE key = 'data_version';`);
  db.close();
  return `${out.join('\n')}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = resolve(new URL('../..', import.meta.url).pathname);
  const file = join(root, '.data/content.sql');
  const sql = buildContentSql(root);
  mkdirSync(join(root, '.data'), { recursive: true });
  writeFileSync(file, sql);
  console.log(`Wrote ${file} (${Math.round(sql.length / 1024)} KB)`);
}
