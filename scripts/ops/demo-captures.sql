-- LOCAL AND CI ONLY. A fresh seed plans every page of the hand-picked stores but has no photos, so
-- the pages built from captures (sections, product and home page guides) are empty. This counts the
-- planned pages as captured; their pictures stay the drawn placeholders. `npm run setup:demo` runs
-- it. Never run it on a remote database: it would call sketches photos.
UPDATE pages SET is_placeholder = 0;
UPDATE screenshots SET is_placeholder = 0, captured_at = '2026-11-25T12:00:00.000Z';
UPDATE sections SET is_placeholder = 0;
UPDATE stores SET is_captured = 1 WHERE status = 'active';
