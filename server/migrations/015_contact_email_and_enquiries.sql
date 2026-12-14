ALTER TABLE enquiry_email_settings
  ADD COLUMN notification_recipient VARCHAR(254) NULL;

ALTER TABLE enquiry_email_jobs
  ADD COLUMN legacy_gmail_sender VARCHAR(254) NULL;

ALTER TABLE enquiries
  MODIFY COLUMN status ENUM('new','contacted','qualified','closed','spam','read','pending','resolved') NOT NULL DEFAULT 'new';
