ALTER TABLE enquiries
  ADD COLUMN subject VARCHAR(180) NOT NULL DEFAULT '';

ALTER TABLE enquiry_email_jobs
  ADD COLUMN recipient VARCHAR(254) NULL,
  ADD COLUMN provider ENUM('resend','smtp') NULL,
  ADD COLUMN provider_email_id CHAR(36) CHARACTER SET ascii NULL,
  ADD COLUMN request_payload MEDIUMTEXT NULL,
  ADD COLUMN first_attempt_at DATETIME NULL,
  ADD COLUMN smtp_in_flight BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN failed_at DATETIME NULL,
  ADD COLUMN delivery_event_at DATETIME(3) NULL,
  ADD UNIQUE KEY enquiry_email_provider_id (provider_email_id),
  ADD KEY enquiry_email_pending (delivered_at,failed_at,provider_email_id,next_attempt);

-- An earlier SMTP attempt without a recorded relay acknowledgement might have sent.
UPDATE enquiry_email_jobs SET provider='smtp',failed_at=UTC_TIMESTAMP()
WHERE delivered_at IS NULL AND attempts>0;
