CREATE TABLE admin_totp (
  user_id INT UNSIGNED PRIMARY KEY,
  active_secret BINARY(48) NULL,
  pending_secret BINARY(48) NULL,
  pending_expires_at DATETIME NULL,
  last_counter BIGINT UNSIGNED NULL,
  CONSTRAINT admin_totp_user FOREIGN KEY (user_id) REFERENCES team_users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE admin_totp_recovery (
  user_id INT UNSIGNED NOT NULL,
  code_hash BINARY(32) NOT NULL,
  PRIMARY KEY (user_id, code_hash),
  CONSTRAINT admin_recovery_user FOREIGN KEY (user_id) REFERENCES admin_totp(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE admin_login_challenges (
  token_hash BINARY(32) PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  account_key BINARY(32) NOT NULL,
  client_hash BINARY(32) NOT NULL,
  expires_at DATETIME NOT NULL,
  INDEX login_challenge_expiry (expires_at),
  CONSTRAINT admin_challenge_user FOREIGN KEY (user_id) REFERENCES team_users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE admin_login_locks (
  lock_key BINARY(32) PRIMARY KEY,
  failures SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  window_start DATETIME NOT NULL,
  blocked_until DATETIME NULL,
  INDEX login_lock_age (window_start)
) ENGINE=InnoDB;

CREATE TABLE admin_login_activity (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id INT UNSIGNED NULL,
  ip VARCHAR(45) CHARACTER SET ascii NULL,
  browser VARCHAR(40) NOT NULL,
  device VARCHAR(40) NOT NULL,
  country VARCHAR(96) NULL,
  region VARCHAR(96) NULL,
  city VARCHAR(96) NULL,
  outcome ENUM('success','password_failed','mfa_required','mfa_failed','locked') NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX login_activity_date (created_at,id),
  INDEX login_activity_user (user_id,outcome,id),
  CONSTRAINT admin_activity_user FOREIGN KEY (user_id) REFERENCES team_users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
