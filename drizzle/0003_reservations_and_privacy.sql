-- One-time redaction inside the migration transaction. Keep operation IDs and timestamps.
-- Store only aggregate counts for the upgrade reconciliation. No raw values are copied.
INSERT INTO audit_logs(category,action,entity_type,entity_id,diff_json,created_at_ms)
SELECT 'CONFIG','PRIVACY_MIGRATION','migration','0003',json_object(
    'reasons',(SELECT count(*) FROM audit_logs WHERE reason IS NOT NULL),
    'notes',(SELECT count(*) FROM leads WHERE follow_up_note IS NOT NULL),
    'certificates',(SELECT count(*) FROM entitlements WHERE redemption_note IS NOT NULL OR void_reason IS NOT NULL),
    'events',(SELECT count(*) FROM campaign_events WHERE session_hash IS NOT NULL OR utm_source IS NOT NULL OR utm_campaign IS NOT NULL),
    'deliveries',(SELECT count(*) FROM telegram_deliveries WHERE lead_id IS NOT NULL OR event_type='LEAD_WON')
  ),unixepoch()*1000
WHERE EXISTS (SELECT 1 FROM campaigns) OR EXISTS (SELECT 1 FROM audit_logs);--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_audit_logs_no_update;--> statement-breakpoint
UPDATE audit_logs SET reason = NULL WHERE reason IS NOT NULL;--> statement-breakpoint
-- Legacy nested notes, contact fields or arbitrary error messages may contain guest data.
UPDATE audit_logs SET diff_json=NULL WHERE diff_json IS NOT NULL AND
  CASE WHEN json_valid(diff_json) THEN EXISTS (
    SELECT 1 FROM json_tree(diff_json)
    WHERE type='text' AND (lower(key) LIKE '%note%' OR lower(key) LIKE '%reason%'
      OR lower(key) LIKE '%phone%' OR lower(key) LIKE '%utm%' OR lower(key) LIKE '%email%'
      OR lower(key) IN ('messenger','message','displayname','customername','name','error','token'))
  ) ELSE 1 END;--> statement-breakpoint
CREATE TRIGGER trg_audit_logs_no_update BEFORE UPDATE ON audit_logs BEGIN SELECT RAISE(ABORT, 'audit_logs is append-only'); END;--> statement-breakpoint
UPDATE leads SET follow_up_note=NULL WHERE follow_up_note IS NOT NULL;--> statement-breakpoint
UPDATE entitlements SET redemption_note=NULL,void_reason=NULL
  WHERE redemption_note IS NOT NULL OR void_reason IS NOT NULL;--> statement-breakpoint
UPDATE campaign_events SET session_hash=NULL, utm_source=NULL, utm_campaign=NULL;--> statement-breakpoint
UPDATE leads SET marketing_consent=0 WHERE erased_at_ms IS NOT NULL OR coalesce(json_extract(consent_snapshot_json,'$.marketingConsentSource'),'') <> 'certificate';--> statement-breakpoint
UPDATE campaigns SET appearance_config_json=json_set(appearance_config_json,'$.pageLayout','spin_first') WHERE json_extract(appearance_config_json,'$.pageLayout')='wheel_first';--> statement-breakpoint
UPDATE campaigns SET pending_draft_json=json_set(pending_draft_json,'$.appearance.pageLayout','spin_first') WHERE json_extract(pending_draft_json,'$.appearance.pageLayout')='wheel_first';--> statement-breakpoint
ALTER TABLE campaigns ADD COLUMN offer_revision INTEGER NOT NULL DEFAULT 1;--> statement-breakpoint
ALTER TABLE campaigns ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 1;--> statement-breakpoint
CREATE TABLE spin_holds (
  token_hash TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL, sector_id TEXT NOT NULL,
  landing REAL NOT NULL CHECK(landing BETWEEN 0.12 AND 0.88),
  respun INTEGER NOT NULL DEFAULT 0 CHECK(respun IN (0,1)),
  expires_ms INTEGER NOT NULL, contact_tag TEXT
);--> statement-breakpoint
CREATE INDEX hold_inventory ON spin_holds(campaign_id,sector_id,expires_ms);--> statement-breakpoint
CREATE INDEX hold_expiry ON spin_holds(expires_ms);--> statement-breakpoint
CREATE TABLE journeys (
  id TEXT PRIMARY KEY NOT NULL, campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK(mode IN ('form_first','spin_first')),
  started_ms INTEGER NOT NULL, input_ms INTEGER, error_ms INTEGER, spin_ms INTEGER, respin_ms INTEGER,
  issued_ms INTEGER, shown_ms INTEGER, clicked_ms INTEGER, booked_ms INTEGER, visited_ms INTEGER,
  visited_by TEXT, lead_id TEXT UNIQUE REFERENCES leads(id) ON DELETE CASCADE
);--> statement-breakpoint
CREATE INDEX journeys_period ON journeys(started_ms,campaign_id);--> statement-breakpoint
ALTER TABLE leads ADD COLUMN next_contact_ms INTEGER;--> statement-breakpoint
ALTER TABLE leads ADD COLUMN contact_attempts INTEGER NOT NULL DEFAULT 0;--> statement-breakpoint
CREATE TABLE campaign_versions (campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE, revision INTEGER NOT NULL, published_ms INTEGER NOT NULL, payload_json TEXT NOT NULL, PRIMARY KEY (campaign_id,revision));
