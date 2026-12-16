CREATE TABLE IF NOT EXISTS `vfx_wallets` (
  `user_id` INT UNSIGNED NOT NULL PRIMARY KEY,
  `coins` INT NOT NULL DEFAULT 0,
  `total_earned` INT NOT NULL DEFAULT 0,
  `referral_code` VARCHAR(16) NOT NULL UNIQUE,
  `referred_by` INT UNSIGNED NULL,
  `referral_count` INT NOT NULL DEFAULT 0,
  `last_daily` VARCHAR(10) NULL,
  `streak` INT NOT NULL DEFAULT 0,
  `whatsapp_started_at` BIGINT NULL,
  `whatsapp_claimed` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vfx_transactions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `amount` INT NOT NULL,
  `reason` VARCHAR(191) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_vfx_tx_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vfx_oauth` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `provider` VARCHAR(32) NOT NULL,
  `subject` VARCHAR(191) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_vfx_oauth` (`provider`, `subject`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
