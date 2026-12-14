ALTER TABLE consultation_requests
  ADD COLUMN visitor_timezone VARCHAR(100) NOT NULL DEFAULT 'Asia/Dhaka',
  ADD COLUMN answers JSON NULL;
