CREATE TABLE IF NOT EXISTS website_campaigns (
 id TEXT PRIMARY KEY CHECK(id='elite-1212-2026'),
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 starts_at INTEGER NOT NULL,
 ends_at INTEGER NOT NULL CHECK(ends_at>starts_at),
 revision INTEGER NOT NULL DEFAULT 1,
 updated_at INTEGER NOT NULL,
 updated_by TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
INSERT OR IGNORE INTO website_campaigns(id,enabled,starts_at,ends_at,updated_at)
 VALUES('elite-1212-2026',0,1797008400000,1797267600000,0);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS website_campaign_exclusions (
 campaign_id TEXT NOT NULL REFERENCES website_campaigns(id),
 product_id TEXT NOT NULL REFERENCES products(id),
 PRIMARY KEY(campaign_id,product_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS website_campaign_claims (
 campaign_id TEXT NOT NULL REFERENCES website_campaigns(id),
 identity_hash TEXT NOT NULL,
 order_id TEXT NOT NULL REFERENCES orders(id),
 created_at INTEGER NOT NULL,
 PRIMARY KEY(campaign_id,identity_hash)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_website_campaign_order ON website_campaign_claims(order_id);
