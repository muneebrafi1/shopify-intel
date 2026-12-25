/// <reference types="node" />
/**
 * Test database: migrations + the generated seed applied to an in-memory node:sqlite database,
 * and API clients/handlers wired to it. The seed SQL is built once per test file.
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSeedFromRoot, type SeedResult } from '../../../scripts/seed/build.ts';
import { createApiClient } from '../../../src/server/api/v1/client.ts';
import type { ApiDeps } from '../../../src/server/api/v1/execute.ts';
import { createApiHandler } from '../../../src/server/api/v1/router.ts';
import { openNodeDb, type NodeDb } from '../../../src/server/db/node-sqlite.ts';
import { createNotifier } from '../../../src/server/notify.ts';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

let seed: SeedResult | null = null;
export const seedResult = (): SeedResult => (seed ??= buildSeedFromRoot(ROOT));

export function migrationsSql(): string {
  const dir = join(ROOT, 'migrations');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => readFileSync(join(dir, f), 'utf8'))
    .join('\n');
}

/** Everything the seeded database is built from; a change to any of it builds a new template. */
function seedFingerprint(): string {
  const hash = createHash('sha256');
  const add = (path: string) => {
    if (statSync(path).isDirectory()) for (const f of readdirSync(path).sort()) add(join(path, f));
    else hash.update(path).update(readFileSync(path));
  };
  for (const dir of ['migrations', 'data', 'scripts/seed', 'src/lib', 'src/server/repo'])
    add(join(ROOT, dir));
  add(join(ROOT, 'scripts/ops/rebuild-section-facet-counts.sql'));
  add(join(ROOT, 'scripts/ops/rebuild-section-type-stats.sql'));
  return hash.digest('hex').slice(0, 16);
}

function fillDb(db: NodeDb): void {
  db.raw.exec(migrationsSql());
  db.raw.exec('BEGIN');
  db.raw.exec(seedResult().sql);
  // The seed is a capture *plan*: pages and screenshots stay placeholders (tests
  // assert that, and ingest replaces them). The library APIs only list captured
  // sections (`is_placeholder = 0`), and d1-sync fills section_facet_counts /
  // section_type_stats — do the same here so unit tests see a post-capture catalog
  // without inventing screenshot bytes.
  db.raw.exec('UPDATE sections SET is_placeholder = 0');
  db.raw.exec(readFileSync(join(ROOT, 'scripts/ops/rebuild-section-facet-counts.sql'), 'utf8'));
  db.raw.exec(readFileSync(join(ROOT, 'scripts/ops/rebuild-section-type-stats.sql'), 'utf8'));
  db.raw.exec('COMMIT');
}

const scratch: string[] = [];
process.on('exit', () => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

let template: string | null = null;
/** Seeding takes seconds, so it happens once per seed version and every database is a copy. */
function seedTemplate(): string {
  if (template) return template;
  const path = join(tmpdir(), `catalog-seed-${seedFingerprint()}.sqlite`);
  if (!existsSync(path)) {
    const dir = mkdtempSync(join(tmpdir(), 'catalog-seed-'));
    scratch.push(dir);
    const draft = join(dir, 'seed.sqlite');
    const db = openNodeDb(draft);
    db.raw.exec('PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;');
    fillDb(db);
    db.close();
    renameSync(draft, path);
  }
  return (template = path);
}

/** A fresh, fully seeded database (a throwaway copy, so tests can write to it). */
export function seededDb(): NodeDb {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-test-'));
  const file = join(dir, 'test.sqlite');
  copyFileSync(seedTemplate(), file);
  const db = openNodeDb(file);
  db.raw.exec(
    'PRAGMA journal_mode = MEMORY; PRAGMA synchronous = OFF; PRAGMA temp_store = MEMORY;',
  );
  // The open handle keeps the data alive; removing the file now means nothing is left behind.
  rmSync(dir, { recursive: true, force: true });
  return db;
}

export const FIXED_NOW = new Date('2026-11-17T12:00:00.000Z');

export function testDeps(db: NodeDb, overrides: Partial<ApiDeps> = {}): ApiDeps {
  return {
    db,
    env: { IP_HASH_SALT: 'test-salt' },
    now: () => FIXED_NOW,
    validateOutput: true,
    // Log-only notifier with a silent log (tests that check notifications pass their own).
    notifier: createNotifier({ log: () => {} }),
    ...overrides,
  };
}

export function setup(overrides: Partial<ApiDeps> = {}) {
  const db = seededDb();
  const deps = testDeps(db, overrides);
  return { db, api: createApiClient(deps), http: createApiHandler(deps) };
}

/** GET helper for the HTTP handler. */
export const get = (http: (r: Request) => Promise<Response>, path: string, init?: RequestInit) =>
  http(new Request(`https://test.local${path}`, init));
