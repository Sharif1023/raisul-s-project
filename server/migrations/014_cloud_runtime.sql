ALTER TABLE media_files
  ADD COLUMN upload_pending BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN upload_user_id INT UNSIGNED NULL,
  ADD KEY media_upload_expiry (upload_pending,created_at),
  ADD KEY media_upload_owner (upload_user_id,upload_pending,created_at);

CREATE TABLE IF NOT EXISTS media_file_parts (
  media_id CHAR(36) CHARACTER SET ascii NOT NULL,
  part_index TINYINT UNSIGNED NOT NULL,
  bytes MEDIUMBLOB NOT NULL,
  PRIMARY KEY (media_id,part_index),
  CONSTRAINT media_part_file FOREIGN KEY (media_id) REFERENCES media_files(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS function_rate_limits (
  bucket BINARY(32) PRIMARY KEY,
  hits INT UNSIGNED NOT NULL,
  expires DATETIME(3) NOT NULL,
  INDEX function_limits_expiry (expires)
) ENGINE=InnoDB;
