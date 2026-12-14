CREATE TABLE customer_locations (
  enquiry_id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
  source ENUM('enquiry','consultation') NOT NULL,
  ip_address VARCHAR(45) CHARACTER SET ascii NULL,
  ip_location JSON NULL,
  gps_location JSON NULL,
  collected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX customer_locations_date (collected_at, enquiry_id),
  INDEX customer_locations_ip (ip_address),
  CONSTRAINT customer_locations_enquiry_fk FOREIGN KEY (enquiry_id) REFERENCES enquiries(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
