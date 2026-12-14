ALTER TABLE site_events
  MODIFY context VARCHAR(120) NOT NULL,
  ADD COLUMN view_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD UNIQUE KEY site_events_view_id (view_id);
