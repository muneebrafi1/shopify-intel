-- 0010_app_jobs.sql — file apps under the job they really do.
--
-- The App Store export put some apps in the wrong category (Okendo, a reviews app, under Loyalty;
-- Route, shipping protection, under Subscriptions), which skewed every ranking by job. The seed
-- applies the same corrections from data/curation/apps.json ("categories", "merge_categories");
-- this brings an existing database in line. On an empty database it changes nothing.
UPDATE apps SET category_id = (SELECT id FROM app_categories WHERE name = 'Reviews')
WHERE slug = 'okendo-reviews' AND EXISTS (SELECT 1 FROM app_categories WHERE name = 'Reviews');

UPDATE apps SET category_id = (SELECT id FROM app_categories WHERE name = 'Shipping & Returns')
WHERE slug IN ('route', 'aftership')
  AND EXISTS (SELECT 1 FROM app_categories WHERE name = 'Shipping & Returns');

UPDATE apps SET category_id = (SELECT id FROM app_categories WHERE name = 'Currency & Translation')
WHERE slug IN ('bestcurrencyconverter', 'mlvautocurrencyswitcher')
  AND EXISTS (SELECT 1 FROM app_categories WHERE name = 'Currency & Translation');

UPDATE apps SET category_id = (SELECT id FROM app_categories WHERE name = 'Testing & Personalization')
WHERE slug = 'octane-ai-quiz-personalization'
  AND EXISTS (SELECT 1 FROM app_categories WHERE name = 'Testing & Personalization');

UPDATE apps SET category_id = (SELECT id FROM app_categories WHERE name = 'Accounts and login')
WHERE slug = 'customr' AND EXISTS (SELECT 1 FROM app_categories WHERE name = 'Accounts and login');

UPDATE apps SET category_id = (SELECT id FROM app_categories WHERE name = 'Cart & Checkout')
WHERE slug = 'veeper-app' AND EXISTS (SELECT 1 FROM app_categories WHERE name = 'Cart & Checkout');

UPDATE apps SET category_id = (SELECT id FROM app_categories WHERE name = 'Chat & Support')
WHERE slug IN ('form-builder-contact-form', 'form-builder-by-hulkapps')
  AND EXISTS (SELECT 1 FROM app_categories WHERE name = 'Chat & Support');

-- Fold near-empty categories into the one people look for.
UPDATE apps SET category_id = (SELECT id FROM app_categories WHERE name = 'Video & UGC')
WHERE category_id = (SELECT id FROM app_categories WHERE name = 'Social & Video')
  AND EXISTS (SELECT 1 FROM app_categories WHERE name = 'Video & UGC');

UPDATE apps SET category_id = (SELECT id FROM app_categories WHERE name = 'Upsell & Bundles')
WHERE category_id = (SELECT id FROM app_categories WHERE name = 'Gifts - Other')
  AND EXISTS (SELECT 1 FROM app_categories WHERE name = 'Upsell & Bundles');

DELETE FROM search_index WHERE kind = 'app-category' AND ref IN ('social-and-video', 'gifts-other');
DELETE FROM app_categories
WHERE name IN ('Social & Video', 'Gifts - Other')
  AND NOT EXISTS (SELECT 1 FROM apps WHERE apps.category_id = app_categories.id);

-- Ranks inside each job, recomputed the way src/server/repo/maintenance.ts does it.
UPDATE app_stats SET rank_in_category = r.place FROM (
  SELECT s.app_id,
    RANK() OVER (PARTITION BY a.status = 'active', a.category_id ORDER BY s.store_count DESC) AS place
  FROM app_stats s JOIN apps a ON a.id = s.app_id
) AS r WHERE r.app_id = app_stats.app_id AND rank_in_category IS NOT r.place;
