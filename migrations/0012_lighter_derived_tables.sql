-- Two derived tables were rewritten with three writes per row (row, primary key, rank index). D1's
-- free plan allows 100,000 writes a day, so they are now clustered on their key: one write per row.
-- Reads are always for one app or one store, a few hundred rows at most, so the rank index is not
-- missed. Contents are derived and refilled by the next live update (scripts/ops/live-update.ts).
DROP TABLE app_co_installs;
CREATE TABLE app_co_installs (
  app_id INTEGER NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
  other_app_id INTEGER NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
  store_count INTEGER NOT NULL,
  PRIMARY KEY (app_id, other_app_id)
) WITHOUT ROWID;

DROP TABLE store_similar;
CREATE TABLE store_similar (
  store_id INTEGER NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
  other_store_id INTEGER NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
  same_theme INTEGER NOT NULL,
  shared_apps INTEGER NOT NULL,
  score REAL NOT NULL,
  PRIMARY KEY (store_id, other_store_id)
) WITHOUT ROWID;

-- The primary key (store_id, app_id, first_seen) already answers "apps of this store".
DROP INDEX idx_store_apps_store;
