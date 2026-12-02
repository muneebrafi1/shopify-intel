-- Design quality flags for Mobbin-style curation (Round 13).
-- Additive only.
ALTER TABLE stores ADD COLUMN design_score REAL NOT NULL DEFAULT 0;
ALTER TABLE stores ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1));

ALTER TABLE sections ADD COLUMN design_score REAL NOT NULL DEFAULT 0;
ALTER TABLE sections ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1));
ALTER TABLE sections ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0 CHECK (is_hidden IN (0, 1));
ALTER TABLE sections ADD COLUMN phash TEXT;

CREATE INDEX IF NOT EXISTS idx_stores_featured_score
  ON stores (is_featured DESC, design_score DESC, list_position);
CREATE INDEX IF NOT EXISTS idx_sections_visible_type
  ON sections (section_type, device, is_hidden, is_featured DESC, design_score DESC);
