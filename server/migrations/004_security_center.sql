CREATE TABLE security_events (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  kind VARCHAR(48) CHARACTER SET ascii NOT NULL,
  severity ENUM('critical','high','medium','low') NOT NULL,
  status ENUM('open','acknowledged','resolved') NOT NULL DEFAULT 'open',
  ip VARCHAR(45) CHARACTER SET ascii COLLATE ascii_bin NULL,
  actor_id INT UNSIGNED NULL,
  target_id INT UNSIGNED NULL,
  route VARCHAR(32) CHARACTER SET ascii NULL,
  occurrences INT UNSIGNED NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  acknowledged_at DATETIME NULL,
  resolved_at DATETIME NULL,
  dedupe_key BINARY(32) NULL,
  UNIQUE KEY security_event_deduplication (dedupe_key),
  INDEX security_event_severity (severity, status, created_at),
  INDEX security_event_timeline (last_seen_at,id),
  INDEX security_event_ip (ip,last_seen_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE security_ip_blocks (
  ip VARCHAR(45) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  reason VARCHAR(160) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  created_by INT UNSIGNED NOT NULL,
  INDEX security_ip_block_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
