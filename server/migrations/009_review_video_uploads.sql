ALTER TABLE media_files
  ADD COLUMN mime_type VARCHAR(32) CHARACTER SET ascii NOT NULL DEFAULT 'image/webp';
