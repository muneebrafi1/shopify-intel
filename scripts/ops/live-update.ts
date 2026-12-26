#!/usr/bin/env node
/// <reference types="node" />
/**
 * Brings a live database in line with this repo without straining it. D1's free plan allows
 * 5 million rows read and 100,000 written a day and stops answering beyond that, while counting
 * everything again reads about 10 million rows. So the counting happens here:
 *
 *   1. copy the live tables into <work>/live.sqlite (a few hundred thousand rows read)
 *   2. run the content SQL and the counts on a second copy, <work>/next.sqlite
 *   3. write only the rows that differ, and refuse above --max-writes
 *
 *   node scripts/ops/live-update.ts --config wrangler.jsonc --work <dir>            # shows the plan
 *   node scripts/ops/live-update.ts --config wrangler.jsonc --work <dir> --apply    # writes it
 *   --persist-to <dir>   rehearse on a local database (Wrangler's local mode) instead of the live one
 *
 * <work>/next.sqlite is also what the precomputed pages are built from (npm run ops:page-cache).
 * Accounts, sessions, clicks and removal requests are neither copied nor written, except the lists
 * of blocked stores, which always win.
 */
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { buildContentSql } from './content-sql.ts';
import { RUNTIME_TABLES, copyTarget, sync, wranglerTarget, type Target } from './d1-sync.ts';

const ROOT = resolve(new URL('../..', import.meta.url).pathname);
const COPIED_RUNTIME = new Set(['capture_blocks', 'store_tombstones']);

/** Copies every content table of the target into a new SQLite file with this repo's schema. */
export function copyLive(target: Target, file: string): DatabaseSync {
  for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(file + suffix, { force: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = OFF; PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;');
  const dir = join(ROOT, 'migrations');
  for (const name of readdirSync(dir).sort())
    if (name.endsWith('.sql')) db.exec(readFileSync(join(dir, name), 'utf8'));
  const tables = (
    db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'search_index_%' AND name NOT LIKE 'sqlite_%'`,
      )
      .all() as Array<{ name: string }>
  ).map((t) => t.name);
  let total = 0;
  for (const table of tables) {
    if (RUNTIME_TABLES.has(table) && !COPIED_RUNTIME.has(table)) continue;
    const cols = (db.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>).map(
      (c) => c.name,
    );
    if (table === 'search_index') cols.unshift('rowid');
    const rows = target.table(table, cols);
    db.exec(`DELETE FROM "${table}"`);
    const insert = db.prepare(
      `INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
    );
    db.exec('BEGIN');
    for (const row of rows) insert.run(...cols.map((c) => row[c] ?? null));
    db.exec('COMMIT');
    total += rows.length;
  }
  console.log(`copied ${total} rows`);
  return db;
}

/** The copy as it should be: texts, listed stores, app lists and every count. */
export function applyContent(file: string): void {
  const db = new DatabaseSync(file);
  db.exec(`BEGIN; ${buildContentSql(ROOT)} COMMIT;`);
  for (const name of ['rebuild-section-facet-counts', 'rebuild-section-type-stats'])
    db.exec(readFileSync(join(ROOT, `scripts/ops/${name}.sql`), 'utf8'));
  db.close();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { values } = parseArgs({
    options: {
      config: { type: 'string', default: 'wrangler.jsonc' },
      db: { type: 'string', default: 'DB' },
      work: { type: 'string' },
      apply: { type: 'boolean', default: false },
      'max-writes': { type: 'string', default: '90000' },
      'persist-to': { type: 'string' },
    },
  });
  if (!values.work) throw new Error('--work <dir> is required');
  const work = resolve(values.work);
  mkdirSync(work, { recursive: true });
  const where = values['persist-to']
    ? ['--local', '--persist-to', resolve(values['persist-to'])]
    : ['--remote'];
  const target = wranglerTarget(resolve(values.config!), values.db!, where);
  const live = copyLive(target, join(work, 'live.sqlite'));
  copyFileSync(join(work, 'live.sqlite'), join(work, 'next.sqlite'));
  applyContent(join(work, 'next.sqlite'));
  const next = new DatabaseSync(join(work, 'next.sqlite'), { readOnly: true });
  sync({
    local: next,
    target: copyTarget(live, target),
    apply: values.apply!,
    maxWrites: Number(values['max-writes']),
    freshCopy: true,
  });
}
