CREATE TABLE IF NOT EXISTS security_checks (
  name VARCHAR(24) PRIMARY KEY,
  state ENUM('healthy','degraded','unavailable','not_configured') NOT NULL,
  summary VARCHAR(200) NOT NULL,
  checked_at DATETIME NOT NULL,
  latency_ms INT UNSIGNED NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS security_email_jobs (
  event_id BIGINT UNSIGNED PRIMARY KEY,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt DATETIME NOT NULL,
  delivered_at DATETIME NULL,
  last_failure VARCHAR(80) NULL,
  INDEX security_mail_ready (delivered_at, next_attempt),
  CONSTRAINT security_mail_event FOREIGN KEY (event_id) REFERENCES security_events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
