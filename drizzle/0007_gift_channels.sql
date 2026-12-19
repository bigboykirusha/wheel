CREATE TABLE `gift_deliveries` (
	`lead_id` text PRIMARY KEY NOT NULL,
	`account_hash` text NOT NULL,
	`channel` text NOT NULL,
	`recipient` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_ms` integer NOT NULL,
	`sent_ms` integer,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `gift_account` ON `gift_deliveries` (`account_hash`);--> statement-breakpoint
CREATE INDEX `gift_pending` ON `gift_deliveries` (`next_ms`) WHERE "gift_deliveries"."recipient" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `gift_links` (
	`hold_hash` text PRIMARY KEY NOT NULL,
	`start_hash` text NOT NULL,
	`channel` text NOT NULL,
	`account_hash` text,
	`context_json` text NOT NULL,
	`recovery_hash` text NOT NULL,
	`created_ms` integer NOT NULL,
	FOREIGN KEY (`hold_hash`) REFERENCES `spin_holds`(`token_hash`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gift_links_start_hash_unique` ON `gift_links` (`start_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `gift_links_account_hash_unique` ON `gift_links` (`account_hash`);