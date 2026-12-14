ALTER TABLE enquiry_email_settings
  ADD COLUMN gmail_app_password VARBINARY(44) NULL;

ALTER TABLE enquiry_email_jobs
  MODIFY COLUMN provider ENUM('resend','smtp','gmail') NULL;

ALTER TABLE enquiry_email_confirmations
  ADD COLUMN provider ENUM('resend','gmail') NOT NULL DEFAULT 'resend',
  ADD COLUMN smtp_in_flight BOOLEAN NOT NULL DEFAULT FALSE;
