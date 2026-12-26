#!/usr/bin/env node
/// <reference types="node" />
/**
 * Row-diff sync of the LOCAL D1 (seed + ingested captures) to a REMOTE D1, so a deploy writes
 * only what changed. The D1 free plan allows 100k rows written per day per account (index
 * updates count too), and a full re-seed is about that, so never re-seed a remote database.
 *
 *   node scripts/ops/d1-sync.ts --config <wrangler config>            # dry run: plan + estimate
 *   node scripts/ops/d1-sync.ts --config <wrangler config> --apply    # write it
 *   --tables stores,apps   only these tables   --max-writes 60000   refuse bigger plans
 *   --local-file snapshot.sqlite   sync from a copy of the local D1 instead of the live one
 *
 * Content tables only. Runtime tables the live site writes (users, sessions, boards, removal
 * requests, capture blocks, tombstones, audit, rate limits, clicks, jobs, webhook events) are
 * never read or written. Opt-outs win: rows of a store that is blocked, tombstoned, hidden or
 * opted out on the remote are never inserted or updated, and its remote status is kept.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';

type Value = string | number | null;
type Row = Record<string, Value>;

/** Written by the Worker's scheduled crawler once it runs: the remote copy is the truth. */
/** Small tables rewritten wholesale when anything changed (see the diff loop). */
const REPLACE_TABLES = new Set(['teardowns', 'teardown_notes']);

export const CRAWL_TABLES = new Set([
  'scans',
  'store_themes',
  'store_apps',
  'store_unresolved_apps',
  'store_pixels',
]);

export const RUNTIME_TABLES = new Set([
  'admin_audit',
  'capture_blocks',
  'clicks',
  'collection_items',
  'collections',
  'mcp_rate_limits',
  'removal_requests',
  'scan_jobs',
  'store_tombstones',
  'user_sessions',
  'users',
  'whop_memberships',
  'whop_webhook_events',
  'd1_migrations',
  'sqlite_sequence',
]);
/** FTS5 table: no primary key, rowids are reassigned on rebuild; keyed by (kind, ref). */
const FTS = 'search_index';
/** Tables whose rows belong to one store (column holding the store id). */
const STORE_COLUMN: Record<string, string> = {
  stores: 'id',
  pages: 'store_id',
  screenshots: 'store_id',
  sections: 'store_id',
  store_apps: 'store_id',
  store_themes: 'store_id',
  store_pixels: 'store_id',
  store_unresolved_apps: 'store_id',
  scans: 'store_id',
};

export const sqlValue = (v: Value): string =>
  v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;

export interface TableDiff {
  table: string;
  inserts: Row[];
  updates: Row[];
  deletes: Row[];
}

/** Diffs two row sets by key. Without a key the whole row is the key (insert/delete only). */
export function diffRows(
  table: string,
  local: Row[],
  remote: Row[],
  key: string[],
  skip: (row: Row) => boolean = () => false,
): TableDiff {
  const cols = local[0] ? Object.keys(local[0]) : remote[0] ? Object.keys(remote[0]) : [];
  const k = key.length ? key : cols;
  const id = (r: Row) => JSON.stringify(k.map((c) => r[c] ?? null));
  const body = (r: Row) => JSON.stringify(cols.map((c) => r[c] ?? null));
  const remoteBy = new Map(remote.map((r) => [id(r), r]));
  const localKeys = new Set<string>();
  const out: TableDiff = { table, inserts: [], updates: [], deletes: [] };
  for (const r of local) {
    const kk = id(r);
    localKeys.add(kk);
    const old = remoteBy.get(kk);
    if (skip(r) || (old && skip(old))) continue;
    if (!old) out.inserts.push(r);
    else if (key.length && body(old) !== body(r)) out.updates.push(r);
  }
  for (const [kk, r] of remoteBy) if (!localKeys.has(kk) && !skip(r)) out.deletes.push(r);
  return out;
}

export function diffSql(
  d: TableDiff,
  key: string[],
  /** Rowids of the target's search rows: finding one by its text columns scans the whole index. */
  rowids?: Map<string, number>,
): string[] {
  const lines: string[] = [];
  const where = (r: Row) => {
    const rowid = rowids?.get(JSON.stringify(key.map((c) => r[c] ?? null)));
    if (rowid !== undefined) return `rowid = ${rowid}`;
    const k = key.length ? key : Object.keys(r);
    return k
      .map((c) => (r[c] === null ? `"${c}" IS NULL` : `"${c}" = ${sqlValue(r[c]!)}`))
      .join(' AND ');
  };
  const insert = (r: Row, upsert: boolean) => {
    const cols = Object.keys(r);
    let s = `INSERT INTO "${d.table}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols
      .map((c) => sqlValue(r[c]!))
      .join(', ')})`;
    const rest = cols.filter((c) => !key.includes(c));
    if (upsert && key.length && rest.length)
      s += ` ON CONFLICT (${key.map((c) => `"${c}"`).join(', ')}) DO UPDATE SET ${rest
        .map((c) => `"${c}" = excluded."${c}"`)
        .join(', ')}`;
    return `${s};`;
  };
  for (const r of d.deletes) lines.push(`DELETE FROM "${d.table}" WHERE ${where(r)};`);
  if (d.table === FTS) {
    for (const r of d.updates) lines.push(`DELETE FROM "${d.table}" WHERE ${where(r)};`);
    for (const r of [...d.updates, ...d.inserts]) lines.push(insert(r, false));
  } else {
    for (const r of [...d.updates, ...d.inserts]) lines.push(insert(r, true));
  }
  return lines;
}

// ---------------------------------------------------------------------------------------------
const ROOT = resolve(new URL('../..', import.meta.url).pathname);

function localDb(file?: string): DatabaseSync {
  if (file) return new DatabaseSync(resolve(file), { readOnly: true });
  const dir = join(ROOT, '.wrangler/state/v3/d1/miniflare-D1DatabaseObject');
  const name = readdirSync(dir).find((f) => f.endsWith('.sqlite') && f !== 'metadata.sqlite');
  if (!name) throw new Error('No local D1. Run `npm run setup` first.');
  return new DatabaseSync(join(dir, name), { readOnly: true });
}

function wrangler(args: string[], attempts = 4): string {
  for (let i = 1; ; i++) {
    try {
      return wranglerOnce(args);
    } catch (e) {
      if (i >= attempts || !String(e).includes('fetch failed')) throw e;
    }
  }
}

function wranglerOnce(args: string[]): string {
  const r = spawnSync('npx', ['wrangler', ...args], {
    cwd: ROOT,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
  });
  if (r.status !== 0)
    throw new Error(`wrangler ${args.slice(0, 3).join(' ')} failed:\n${r.stderr || r.stdout}`);
  return r.stdout;
}

/** Where the current rows of the target come from: the database itself, or a copy just made of it. */
export interface Target {
  all: (sql: string) => Row[];
  table: (table: string, cols: string[], where?: string) => Row[];
  /** Runs one SQL file; returns the rows written as Wrangler reports them. */
  apply: (file: string) => string;
}

/** `where`: `--remote`, or `--local --persist-to <dir>` to rehearse on a local database. */
export function wranglerTarget(config: string, db: string, where = ['--remote']): Target {
  const all = (sql: string) => {
    const args = ['d1', 'execute', db, ...where, '--json', '--config', config, '--command', sql];
    const out = wrangler(args);
    const parsed = JSON.parse(out.slice(out.indexOf('['))) as Array<{ results: Row[] }>;
    return parsed.flatMap((p) => p.results);
  };
  return {
    all,
    table(table, cols, filter = '') {
      const rows: Row[] = [];
      const page = 5000;
      const list = cols.map((c) => `"${c}"`).join(', ');
      for (let off = 0; ; off += page) {
        const chunk = all(`SELECT ${list} FROM "${table}" ${filter} LIMIT ${page} OFFSET ${off}`);
        rows.push(...chunk);
        if (chunk.length < page) return rows;
      }
    },
    apply(file) {
      for (let attempt = 1; ; attempt++) {
        try {
          const args = ['d1', 'execute', db, ...where, '--yes', '--config', config, '--file', file];
          const out = wranglerOnce(args);
          return [...out.matchAll(/"rows_written": (\d+)/g)].at(-1)?.[1] ?? '?';
        } catch (e) {
          // Each file is one transaction, so a timed-out step is safe to re-run.
          if (attempt >= 4 || !/timed out|fetch failed/i.test(String(e))) throw e;
        }
      }
    },
  };
}

/** The same, with the reads answered by a copy that was just made of the target. */
export function copyTarget(copy: DatabaseSync, target: Target): Target {
  return {
    all: (sql) => copy.prepare(sql).all() as Row[],
    table: (table, cols, filter = '') =>
      copy
        .prepare(`SELECT ${cols.map((c) => `"${c}"`).join(', ')} FROM "${table}" ${filter}`)
        .all() as Row[],
    apply: target.apply,
  };
}

export interface SyncOptions {
  local: DatabaseSync;
  target: Target;
  apply: boolean;
  maxWrites: number;
  /** Only these tables. */
  tables?: string[];
  /** Leave the tables the scheduled crawler writes alone. */
  keepRemoteCrawl?: boolean;
  /** Only rows of these stores (domains) in per-store tables. */
  stores?: string[];
  /**
   * `local` was copied from the target a moment ago, so a store that is hidden there and shown here
   * was brought back on purpose. Stores that asked to go stay protected.
   */
  freshCopy?: boolean;
}

async function main() {
  const { values } = parseArgs({
    options: {
      config: { type: 'string' },
      db: { type: 'string', default: 'DB' },
      apply: { type: 'boolean', default: false },
      tables: { type: 'string' },
      'max-writes': { type: 'string', default: '90000' },
      /** Also skip the crawl history tables (set once the scheduled crawler is live). */
      'keep-remote-crawl': { type: 'boolean', default: false },
      /** A copy of the local D1 sqlite file to sync from (default: the live local D1). */
      'local-file': { type: 'string' },
      /** Only rows of these stores (comma-separated domains) in per-store tables. */
      stores: { type: 'string' },
    },
  });
  if (!values.config) throw new Error('--config <wrangler config for the remote> is required');
  const target = wranglerTarget(resolve(values.config), values.db!);
  const wrote = sync({
    local: localDb(values['local-file']),
    target,
    apply: values.apply!,
    maxWrites: Number(values['max-writes']),
    ...(values.tables ? { tables: values.tables.split(',') } : {}),
    ...(values.stores ? { stores: values.stores.split(',') } : {}),
    keepRemoteCrawl: values['keep-remote-crawl']!,
  });
  if (!wrote) return;
  // Refresh precomputed section facets so library pages do not scan 38k rows per request.
  for (const name of ['rebuild-section-facet-counts', 'rebuild-section-type-stats']) {
    target.apply(join(ROOT, `scripts/ops/${name}.sql`));
    console.log(`  ran ${name}`);
  }
  console.log(
    '  next: npm run ops:og-images -- --local-file <snapshot> --out-dir <dir> [--upload] && npm run ops:page-cache -- --local-file <snapshot> --out-dir <dir> [--upload]',
  );
}

/** Writes what differs between `local` and the target. Returns whether anything was written. */
export function sync(options: SyncOptions): boolean {
  const { local, target } = options;
  const all = (
    local
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '_cf_%'
       AND name NOT LIKE '${FTS}_%' ORDER BY name`,
      )
      .all() as Array<{ name: string }>
  ).map((r) => r.name);
  const wanted = options.tables ? new Set(options.tables) : null;
  const onlyStores = options.stores
    ? (
        local
          .prepare(`SELECT id FROM stores WHERE domain IN (SELECT value FROM json_each(?))`)
          .all(JSON.stringify(options.stores)) as Array<{ id: number }>
      ).map((r) => r.id)
    : null;
  if (onlyStores && !wanted) throw new Error('--stores needs --tables (per-store tables only)');
  const tables = all.filter(
    (t) =>
      !RUNTIME_TABLES.has(t) &&
      !(options.keepRemoteCrawl && CRAWL_TABLES.has(t)) &&
      (!wanted || wanted.has(t)),
  );

  // Opt-outs on the remote win over anything local.
  const blocked = new Set(
    target
      .all(`SELECT domain FROM capture_blocks UNION SELECT domain FROM store_tombstones`)
      .map((r) => String(r.domain)),
  );
  const remoteStores = target.all(`SELECT id, domain, status, opted_out_at FROM stores`);
  const protectedIds = new Set(
    remoteStores
      .filter(
        (s) =>
          blocked.has(String(s.domain)) ||
          (options.freshCopy
            ? s.opted_out_at !== null || s.status === 'opted_out'
            : s.status !== 'active'),
      )
      .map((s) => Number(s.id)),
  );
  console.log(
    `remote: ${remoteStores.length} stores, ${protectedIds.size} protected (opt-out/hidden/blocked)`,
  );

  // Parent tables first (foreign keys), children last; deletes run in reverse.
  const deps = new Map<string, string[]>();
  for (const t of tables) {
    const fks = local.prepare(`PRAGMA foreign_key_list("${t}")`).all() as Array<{ table: string }>;
    deps.set(
      t,
      fks.map((f) => f.table).filter((x) => x !== t && tables.includes(x)),
    );
  }
  const order: string[] = [];
  const visit = (t: string, seen = new Set<string>()) => {
    if (order.includes(t) || seen.has(t)) return;
    seen.add(t);
    for (const d of deps.get(t) ?? []) visit(d, seen);
    order.push(t);
  };
  for (const t of tables) visit(t);

  const diffs: Array<{
    d: TableDiff;
    key: string[];
    indexes: number;
    replaceAll?: { rows: Row[]; where: string };
  }> = [];
  for (const t of order) {
    const info = local.prepare(`PRAGMA table_info("${t}")`).all() as Array<{
      name: string;
      pk: number;
    }>;
    const cols = info.map((c) => c.name);
    const key =
      t === FTS
        ? ['kind', 'ref']
        : info
            .filter((c) => c.pk > 0)
            .sort((a, b) => a.pk - b.pk)
            .map((c) => c.name);
    const sc = STORE_COLUMN[t];
    if (onlyStores && !sc) throw new Error(`--stores: ${t} is not a per-store table`);
    const where = onlyStores ? `WHERE "${sc}" IN (${onlyStores.join(', ')})` : '';
    const localRows = local
      .prepare(`SELECT ${cols.map((c) => `"${c}"`).join(', ')} FROM "${t}" ${where}`)
      .all() as Row[];
    const remoteRows = target.table(t, cols, where);
    // The Worker's crawler owns its cursor and last-run keys in meta once it is live.
    const skip = sc
      ? (r: Row) => protectedIds.has(Number(r[sc]))
      : t === 'meta' && options.keepRemoteCrawl
        ? (r: Row) => String(r.key).startsWith('crawl_')
        : undefined;
    const d = diffRows(t, localRows, remoteRows, key, skip);
    const indexList = local.prepare(`PRAGMA index_list("${t}")`).all() as Array<{
      unique: number;
      origin: string;
    }>;
    const indexes = indexList.length;
    // A second UNIQUE key (e.g. teardown_notes (teardown_id, n)) can collide mid-upsert when ids
    // shift; such (small) tables are replaced wholesale when anything changed.
    // Only for tables whose ids can shift and that nothing else points at; stable-id tables
    // (apps: slug is unique too) are upserted, since deleting them would cascade into their children.
    const extraUnique =
      REPLACE_TABLES.has(t) && indexList.some((i) => i.unique && i.origin === 'u');
    const changed = d.inserts.length + d.updates.length + d.deletes.length > 0;
    diffs.push({
      d,
      key,
      indexes,
      ...(extraUnique && changed && !skip ? { replaceAll: { rows: localRows, where } } : {}),
    });
    const n = d.inserts.length + d.updates.length + d.deletes.length;
    if (n)
      console.log(`${t.padEnd(24)} +${d.inserts.length} ~${d.updates.length} -${d.deletes.length}`);
  }
  // Every changed row writes the row plus one entry per index (FTS: several shadow rows).
  const estimate = diffs.reduce((sum, { d, indexes }) => {
    const per = d.table === FTS ? 6 : 1 + indexes;
    return (
      sum +
      (d.inserts.length + d.deletes.length + d.updates.length * (d.table === FTS ? 2 : 1)) * per
    );
  }, 0);
  console.log(`estimated rows written: ~${estimate}`);

  const rowids = new Map(
    diffs.some(({ d }) => d.table === FTS && d.deletes.length + d.updates.length > 0)
      ? target
          .all(`SELECT rowid AS id, kind, ref FROM "${FTS}"`)
          .map((row) => [JSON.stringify([row.kind, row.ref]), Number(row.id)] as const)
      : [],
  );

  // Applied as one file per table and phase, in FK-safe order, so no single request is huge and
  // no step relies on deferred FK checks across D1's internal batching: upserts parent-first
  // (FTS rows deleted just before they are re-inserted), then deletes children-first.
  const steps: Array<{ name: string; lines: string[] }> = [];
  for (const { d, key, replaceAll } of diffs) {
    if (replaceAll) {
      const cols = Object.keys(replaceAll.rows[0] ?? {});
      steps.push({
        name: `replace-${d.table}`,
        lines: [
          `DELETE FROM "${d.table}" ${replaceAll.where};`,
          ...replaceAll.rows.map(
            (r) =>
              `INSERT INTO "${d.table}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols
                .map((c) => sqlValue(r[c]!))
                .join(', ')});`,
          ),
        ],
      });
      continue;
    }
    if (d.table === FTS && (d.deletes.length || d.updates.length))
      steps.push({
        name: `del-${d.table}`,
        lines: diffSql({ ...d, inserts: [], updates: [] }, key, rowids),
      });
    const up = diffSql({ ...d, deletes: [] }, key, d.table === FTS ? rowids : undefined);
    if (up.length) steps.push({ name: `up-${d.table}`, lines: up });
  }
  for (const { d, key, replaceAll } of [...diffs].reverse()) {
    if (replaceAll || d.table === FTS || !d.deletes.length) continue;
    steps.push({ name: `del-${d.table}`, lines: diffSql({ ...d, inserts: [], updates: [] }, key) });
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '');
  const dir = join(ROOT, `.data/sync/${stamp}`);
  mkdirSync(dir, { recursive: true });
  const files = steps.map((st, i) => {
    const file = join(dir, `${String(i + 1).padStart(2, '0')}-${st.name}.sql`);
    writeFileSync(file, `PRAGMA defer_foreign_keys = true;\n${st.lines.join('\n')}\n`);
    return file;
  });
  console.log(
    `plan: ${steps.reduce((n, st) => n + st.lines.length, 0)} statements in ${files.length} steps → ${dir}`,
  );
  if (!options.apply) return false;
  if (!files.length) {
    console.log('nothing to apply');
    return false;
  }
  if (estimate > options.maxWrites) {
    console.error(
      `refusing: about ${estimate} rows written is more than ${options.maxWrites} (split it with --tables)`,
    );
    process.exit(1);
  }
  for (const file of files)
    console.log(`  applied ${file.split('/').pop()} (${target.apply(file)} rows written)`);
  return true;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  await main();
}
