-- Device approval control plane (InfinityFree MySQL)
-- Import via phpMyAdmin, then point config.php at this database.

CREATE TABLE IF NOT EXISTS devices (
  device_id VARCHAR(64) NOT NULL,
  display_name VARCHAR(255) NOT NULL DEFAULT '',
  platform VARCHAR(64) NOT NULL DEFAULT 'unknown',
  model VARCHAR(255) NOT NULL DEFAULT '',
  status ENUM('pending', 'approved', 'denied') NOT NULL DEFAULT 'pending',
  is_admin TINYINT(1) NOT NULL DEFAULT 0,
  admin_token VARCHAR(128) NULL DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  decided_at DATETIME NULL DEFAULT NULL,
  PRIMARY KEY (device_id),
  KEY idx_status (status),
  KEY idx_admin_token (admin_token)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
