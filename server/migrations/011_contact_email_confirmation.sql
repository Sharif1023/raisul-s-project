CREATE TABLE IF NOT EXISTS enquiry_email_confirmations (
  enquiry_id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
  reference_id CHAR(36) CHARACTER SET ascii NOT NULL UNIQUE,
  generation CHAR(36) CHARACTER SET ascii NULL UNIQUE,
  token_hash BINARY(32) NULL UNIQUE,
  expires_at DATETIME NULL,
  next_attempt DATETIME NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  sender VARCHAR(254) NULL,
  link_origin VARCHAR(255) NULL,
  logo_url VARCHAR(1800) NULL,
  provider_email_id CHAR(36) CHARACTER SET ascii NULL,
  accepted_at DATETIME NULL,
  failed_at DATETIME NULL,
  rate_limited_at DATETIME NULL,
  verified_at DATETIME NULL,
  CONSTRAINT confirmation_enquiry FOREIGN KEY (enquiry_id) REFERENCES enquiries(id) ON DELETE CASCADE,
  INDEX confirmation_delivery (next_attempt, enquiry_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS enquiry_confirmation_limits (
  recipient_hash BINARY(32) PRIMARY KEY,
  window_started_at DATETIME NOT NULL,
  last_requested_at DATETIME NULL,
  request_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  INDEX confirmation_limit_retention (window_started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
