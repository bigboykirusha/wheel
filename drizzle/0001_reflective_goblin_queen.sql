ALTER TABLE `campaigns` ADD `pending_draft_json` text;--> statement-breakpoint
ALTER TABLE `clinic_settings` ADD `telegram_enabled` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `clinic_settings` ADD `last_telegram_test_at_ms` integer;--> statement-breakpoint
ALTER TABLE `clinic_settings` ADD `last_telegram_test_status` text;--> statement-breakpoint
ALTER TABLE `clinic_settings` ADD `clinic_ip_allowlist` text DEFAULT '' NOT NULL;
