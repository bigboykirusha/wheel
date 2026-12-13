-- Replace legacy table defaults in the same migration transaction. No tables reference this singleton.
CREATE TABLE `__new_clinic_settings` (
	`id` integer PRIMARY KEY DEFAULT 1 NOT NULL,
	`telegram_enabled` integer DEFAULT false NOT NULL,
	`telegram_chat_ids_json` text DEFAULT '[]' NOT NULL,
	`telegram_include_pii` integer DEFAULT false NOT NULL,
	`telegram_include_utm` integer DEFAULT false NOT NULL,
	`last_telegram_test_at_ms` integer,
	`last_telegram_test_status` text,
	`yandex_metrica_id` text DEFAULT '' NOT NULL,
	`vk_pixel_id` text DEFAULT '' NOT NULL,
	`default_sqns_booking_url` text DEFAULT '' NOT NULL,
	`clinic_ip_allowlist` text DEFAULT '' NOT NULL,
	`data_retention_days` integer DEFAULT 365 NOT NULL,
	`updated_at_ms` integer NOT NULL,
	CONSTRAINT "chk_clinic_settings_singleton" CHECK("__new_clinic_settings"."id" = 1)
);
--> statement-breakpoint
INSERT INTO `__new_clinic_settings`("id", "telegram_enabled", "telegram_chat_ids_json", "telegram_include_pii", "telegram_include_utm", "last_telegram_test_at_ms", "last_telegram_test_status", "yandex_metrica_id", "vk_pixel_id", "default_sqns_booking_url", "clinic_ip_allowlist", "data_retention_days", "updated_at_ms") SELECT "id", "telegram_enabled", "telegram_chat_ids_json", "telegram_include_pii", "telegram_include_utm", "last_telegram_test_at_ms", "last_telegram_test_status", "yandex_metrica_id", "vk_pixel_id", "default_sqns_booking_url", "clinic_ip_allowlist", "data_retention_days", "updated_at_ms" FROM `clinic_settings`;--> statement-breakpoint
DROP TABLE `clinic_settings`;--> statement-breakpoint
ALTER TABLE `__new_clinic_settings` RENAME TO `clinic_settings`;--> statement-breakpoint
-- A single initialization path for Nitro, CLI, seed and provisioning.
INSERT OR IGNORE INTO clinic_settings
  (id, telegram_enabled, yandex_metrica_id, vk_pixel_id, default_sqns_booking_url, updated_at_ms)
  VALUES (1,0,'','','https://app3.sqns.ru/booking/booking?orgid=15452',unixepoch()*1000);--> statement-breakpoint
-- Do not retry legacy messages containing personal data. Staff may rebuild a safe notification.
UPDATE telegram_deliveries
   SET payload_text='[REDACTED]', last_error=NULL, status=CASE WHEN status='PENDING' THEN 'CANCELLED' ELSE status END
 WHERE lead_id IS NOT NULL OR event_type='LEAD_WON';--> statement-breakpoint
UPDATE clinic_settings SET telegram_include_pii=0,telegram_include_utm=0,
  telegram_enabled=CASE WHEN telegram_chat_ids_json='[]' THEN 0 ELSE telegram_enabled END;--> statement-breakpoint
ALTER TABLE journeys ADD COLUMN untracked INTEGER NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE journeys ADD COLUMN error_kind TEXT;--> statement-breakpoint
ALTER TABLE journeys ADD COLUMN rejection TEXT;--> statement-breakpoint
ALTER TABLE journeys ADD COLUMN visited_source TEXT;--> statement-breakpoint
ALTER TABLE journeys ADD COLUMN contacted_ms INTEGER;--> statement-breakpoint
ALTER TABLE spin_holds ADD COLUMN attempt_hash TEXT;--> statement-breakpoint
CREATE UNIQUE INDEX hold_attempt ON spin_holds(attempt_hash);--> statement-breakpoint
CREATE INDEX journeys_campaign_period ON journeys(campaign_id,started_ms);--> statement-breakpoint
CREATE INDEX events_retention ON campaign_events(created_at_ms);--> statement-breakpoint
CREATE INDEX leads_retention ON leads(created_at_ms) WHERE erased_at_ms IS NULL;--> statement-breakpoint
CREATE INDEX entitlements_campaign_period ON entitlements(campaign_id,created_at_ms);--> statement-breakpoint
CREATE INDEX entitlements_period ON entitlements(created_at_ms);--> statement-breakpoint
CREATE TABLE follow_up_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES user(id) ON DELETE SET NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('NO_ANSWER','CONTACTED','BOOKED','LOST')),
  called_ms INTEGER NOT NULL, next_contact_ms INTEGER
);--> statement-breakpoint
CREATE INDEX calls_lead ON follow_up_calls(lead_id,called_ms);--> statement-breakpoint
CREATE TABLE policy_editions (
  sha256 TEXT PRIMARY KEY NOT NULL,
  content_json TEXT NOT NULL
);
