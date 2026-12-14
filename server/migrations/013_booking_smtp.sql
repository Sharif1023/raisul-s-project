CREATE TABLE IF NOT EXISTS smtp_accounts (
  id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
  provider ENUM('gmail','workspace','hosting','custom') NOT NULL,
  sender VARCHAR(254) NOT NULL,
  host VARCHAR(253) CHARACTER SET ascii NOT NULL,
  port SMALLINT UNSIGNED NOT NULL,
  security ENUM('ssl','starttls') NOT NULL,
  username VARCHAR(254) NOT NULL,
  password_sealed VARBINARY(2100) NOT NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  connection_status ENUM('untested','connected','failed') NOT NULL DEFAULT 'untested',
  last_success_at DATETIME NULL,
  last_error VARCHAR(240) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS booking_email_settings (
  id TINYINT UNSIGNED PRIMARY KEY,
  active_id CHAR(36) CHARACTER SET ascii NULL,
  managed BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT booking_email_active FOREIGN KEY (active_id) REFERENCES smtp_accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT INTO booking_email_settings (id) VALUES (1) ON DUPLICATE KEY UPDATE id=id;

ALTER TABLE enquiry_email_jobs
  MODIFY COLUMN provider ENUM('resend','smtp','gmail','managed') NULL,
  ADD COLUMN smtp_snapshot MEDIUMBLOB NULL,
  ADD COLUMN last_error VARCHAR(240) NULL,
  ADD COLUMN managed_queued_at DATETIME(3) NULL,
  ADD INDEX enquiry_managed_history (provider,managed_queued_at,enquiry_id),
  ADD INDEX enquiry_managed_ready (provider,delivered_at,failed_at,smtp_in_flight,next_attempt,enquiry_id);

ALTER TABLE enquiry_email_confirmations
  MODIFY COLUMN provider ENUM('resend','gmail','managed') NOT NULL DEFAULT 'resend',
  ADD COLUMN smtp_snapshot MEDIUMBLOB NULL,
  ADD COLUMN booking_payload MEDIUMTEXT NULL,
  ADD COLUMN last_error VARCHAR(240) NULL,
  ADD COLUMN managed_queued_at DATETIME(3) NULL,
  ADD INDEX confirmation_managed_history (provider,managed_queued_at,enquiry_id),
  ADD INDEX confirmation_managed_ready (provider,smtp_in_flight,next_attempt,enquiry_id);
