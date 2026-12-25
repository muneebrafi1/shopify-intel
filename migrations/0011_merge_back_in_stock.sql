-- 0011_merge_back_in_stock.sql — two records for one app become one.
--
-- AMP bought Back in Stock, and the scan found the app under both names: 'backinstock' (its App
-- Store listing, "Amp Back in Stock & Preorder +") and 'amp-back-in-stock' (its script host). The
-- seed joins them through data/curation/apps.json ("same_app"); this does the same for an existing
-- database. The old name stays as an alias, so new scans and old links keep working. On a database
-- without the second record it changes nothing.

-- Stores with both: keep the listing's row.
DELETE FROM store_apps
WHERE app_id = (SELECT id FROM apps WHERE slug = 'amp-back-in-stock')
  AND EXISTS (SELECT 1 FROM apps WHERE slug = 'backinstock')
  AND store_id IN (
    SELECT store_id FROM store_apps
    WHERE app_id = (SELECT id FROM apps WHERE slug = 'backinstock') AND removed_at IS NULL
  );
UPDATE OR REPLACE store_apps SET app_id = (SELECT id FROM apps WHERE slug = 'backinstock')
WHERE app_id = (SELECT id FROM apps WHERE slug = 'amp-back-in-stock')
  AND EXISTS (SELECT 1 FROM apps WHERE slug = 'backinstock');

UPDATE sections SET app_id = (SELECT id FROM apps WHERE slug = 'backinstock')
WHERE app_id = (SELECT id FROM apps WHERE slug = 'amp-back-in-stock')
  AND EXISTS (SELECT 1 FROM apps WHERE slug = 'backinstock');

UPDATE stores SET app_count =
    (SELECT COUNT(*) FROM store_apps sa WHERE sa.store_id = stores.id AND sa.removed_at IS NULL)
  + (SELECT COUNT(*) FROM store_unresolved_apps su
     WHERE su.store_id = stores.id AND su.removed_at IS NULL)
WHERE EXISTS (SELECT 1 FROM apps WHERE slug = 'amp-back-in-stock')
  AND id IN (SELECT store_id FROM store_apps
             WHERE app_id = (SELECT id FROM apps WHERE slug = 'backinstock'));

DELETE FROM comparisons WHERE kind = 'app'
  AND (SELECT id FROM apps WHERE slug = 'amp-back-in-stock') IN (a_id, b_id);
DELETE FROM search_index WHERE kind = 'app' AND ref = 'amp-back-in-stock';

-- The record goes (its rows in the summary tables go with it) and its name becomes an alias.
DELETE FROM apps WHERE slug = 'amp-back-in-stock'
  AND EXISTS (SELECT 1 FROM apps WHERE slug = 'backinstock');
INSERT OR IGNORE INTO app_aliases (slug, app_id)
SELECT 'amp-back-in-stock', id FROM apps WHERE slug = 'backinstock';

UPDATE app_stats SET
  store_count = (SELECT COUNT(DISTINCT sa.store_id) FROM store_apps sa JOIN stores s ON s.id = sa.store_id
                 WHERE sa.app_id = app_stats.app_id AND sa.removed_at IS NULL AND s.status = 'active'),
  curated_store_count = (SELECT COUNT(DISTINCT sa.store_id) FROM store_apps sa JOIN stores s ON s.id = sa.store_id
                 WHERE sa.app_id = app_stats.app_id AND sa.removed_at IS NULL AND s.status = 'active'
                   AND s.is_curated = 1)
WHERE app_id = (SELECT id FROM apps WHERE slug = 'backinstock');
UPDATE app_stats SET rank_overall = r.overall, rank_in_category = r.place FROM (
  SELECT s.app_id,
    RANK() OVER (PARTITION BY a.status = 'active' ORDER BY s.store_count DESC) AS overall,
    RANK() OVER (PARTITION BY a.status = 'active', a.category_id ORDER BY s.store_count DESC) AS place
  FROM app_stats s JOIN apps a ON a.id = s.app_id
) AS r WHERE r.app_id = app_stats.app_id
  AND (rank_overall IS NOT r.overall OR rank_in_category IS NOT r.place);
