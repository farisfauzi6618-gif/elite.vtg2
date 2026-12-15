CREATE TABLE website_campaigns_reusable(id TEXT PRIMARY KEY,enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),starts_at INTEGER NOT NULL,ends_at INTEGER NOT NULL CHECK(ends_at>starts_at),revision INTEGER NOT NULL DEFAULT 1,updated_at INTEGER NOT NULL,updated_by TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
INSERT INTO website_campaigns_reusable SELECT * FROM website_campaigns;
--> statement-breakpoint
CREATE TABLE website_campaign_exclusions_reusable(campaign_id TEXT NOT NULL REFERENCES website_campaigns_reusable(id),product_id TEXT NOT NULL REFERENCES products(id),PRIMARY KEY(campaign_id,product_id));
--> statement-breakpoint
INSERT INTO website_campaign_exclusions_reusable SELECT * FROM website_campaign_exclusions;
--> statement-breakpoint
CREATE TABLE website_campaign_claims_reusable(campaign_id TEXT NOT NULL REFERENCES website_campaigns_reusable(id),identity_hash TEXT NOT NULL,order_id TEXT NOT NULL REFERENCES orders(id),created_at INTEGER NOT NULL,PRIMARY KEY(campaign_id,identity_hash));
--> statement-breakpoint
INSERT INTO website_campaign_claims_reusable SELECT * FROM website_campaign_claims;
--> statement-breakpoint
DROP TABLE website_campaign_exclusions;
--> statement-breakpoint
DROP TABLE website_campaign_claims;
--> statement-breakpoint
DROP TABLE website_campaigns;
--> statement-breakpoint
ALTER TABLE website_campaigns_reusable RENAME TO website_campaigns;
--> statement-breakpoint
ALTER TABLE website_campaign_exclusions_reusable RENAME TO website_campaign_exclusions;
--> statement-breakpoint
ALTER TABLE website_campaign_claims_reusable RENAME TO website_campaign_claims;
--> statement-breakpoint
CREATE INDEX idx_website_campaign_order ON website_campaign_claims(order_id);
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN name TEXT NOT NULL DEFAULT 'ELITE 12.12';
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN campaign_type TEXT NOT NULL DEFAULT 'product' CHECK(campaign_type IN ('product','shipping'));
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN description TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN lifecycle TEXT NOT NULL DEFAULT 'published' CHECK(lifecycle IN ('draft','published','archived'));
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN discount_type TEXT NOT NULL DEFAULT 'percentage' CHECK(discount_type IN ('percentage','fixed'));
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN discount_value INTEGER NOT NULL DEFAULT 12;
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN maximum_discount INTEGER DEFAULT 50000;
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN minimum_purchase INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN eligibility TEXT NOT NULL DEFAULT 'all' CHECK(eligibility IN ('all','selected'));
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN shipping_services TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN budget INTEGER;
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN once_per_customer INTEGER NOT NULL DEFAULT 1 CHECK(once_per_customer IN (0,1));
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN banner_type TEXT NOT NULL DEFAULT 'text' CHECK(banner_type IN ('none','text','image'));
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN banner_json TEXT NOT NULL DEFAULT '{"headline":"12% OFF","subheadline":"(Max 50.000)","supportingText":"Tanpa minimal pembelian · 1 kali untuk 1 pelanggan","ctaLabel":"","ctaHref":""}';
--> statement-breakpoint
ALTER TABLE website_campaigns ADD COLUMN banner_asset_id TEXT;
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN campaign_snapshot TEXT;
--> statement-breakpoint
CREATE TABLE website_campaign_products(campaign_id TEXT NOT NULL REFERENCES website_campaigns(id),product_id TEXT NOT NULL REFERENCES products(id),PRIMARY KEY(campaign_id,product_id));
--> statement-breakpoint
CREATE TABLE website_campaign_budget_holds(order_id TEXT PRIMARY KEY REFERENCES orders(id),campaign_id TEXT NOT NULL REFERENCES website_campaigns(id),amount INTEGER NOT NULL CHECK(amount>=0),expires_at INTEGER NOT NULL);
--> statement-breakpoint
INSERT INTO website_campaign_budget_holds(order_id,campaign_id,amount,expires_at) SELECT id,discount_voucher_id,discount_amount,created_at+604800000 FROM orders WHERE discount_voucher_id IN (SELECT id FROM website_campaigns) AND discount_amount>0;
--> statement-breakpoint
CREATE INDEX idx_campaign_budget_holds_campaign ON website_campaign_budget_holds(campaign_id,expires_at);
--> statement-breakpoint
CREATE INDEX idx_campaign_budget_holds_expiry ON website_campaign_budget_holds(expires_at);
--> statement-breakpoint
CREATE TABLE website_campaign_banner_assets(id TEXT PRIMARY KEY,storage_key TEXT NOT NULL,content_type TEXT NOT NULL,bytes INTEGER NOT NULL,width INTEGER NOT NULL,height INTEGER NOT NULL,created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE website_campaign_audit(id TEXT PRIMARY KEY,campaign_id TEXT NOT NULL,action TEXT NOT NULL,actor TEXT NOT NULL,summary TEXT NOT NULL,created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX idx_campaign_audit_campaign ON website_campaign_audit(campaign_id,created_at);
--> statement-breakpoint
CREATE TABLE website_campaign_state(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL);
--> statement-breakpoint
INSERT INTO website_campaign_state VALUES(1,1);
--> statement-breakpoint
CREATE INDEX idx_campaign_schedule ON website_campaigns(enabled,lifecycle,starts_at,ends_at);
--> statement-breakpoint
CREATE TRIGGER campaign_no_overlap_insert BEFORE INSERT ON website_campaigns WHEN NEW.enabled=1 AND NEW.lifecycle='published' AND EXISTS(SELECT 1 FROM website_campaigns c WHERE c.enabled=1 AND c.lifecycle='published' AND c.starts_at<NEW.ends_at AND c.ends_at>NEW.starts_at) BEGIN SELECT RAISE(ABORT,'campaign_schedule_overlap'); END;
--> statement-breakpoint
CREATE TRIGGER campaign_no_overlap_update BEFORE UPDATE OF enabled,lifecycle,starts_at,ends_at ON website_campaigns WHEN NEW.enabled=1 AND NEW.lifecycle='published' AND EXISTS(SELECT 1 FROM website_campaigns c WHERE c.id!=NEW.id AND c.enabled=1 AND c.lifecycle='published' AND c.starts_at<NEW.ends_at AND c.ends_at>NEW.starts_at) BEGIN SELECT RAISE(ABORT,'campaign_schedule_overlap'); END;
--> statement-breakpoint
CREATE TRIGGER campaign_revision_insert AFTER INSERT ON website_campaigns BEGIN UPDATE website_campaign_state SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER campaign_revision_update AFTER UPDATE ON website_campaigns BEGIN UPDATE website_campaign_state SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER campaign_revision_delete AFTER DELETE ON website_campaigns BEGIN UPDATE website_campaign_state SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER campaign_budget_revision_insert AFTER INSERT ON website_campaign_budget_holds BEGIN UPDATE website_campaign_state SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER campaign_budget_revision_update AFTER UPDATE ON website_campaign_budget_holds BEGIN UPDATE website_campaign_state SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER campaign_budget_revision_delete AFTER DELETE ON website_campaign_budget_holds BEGIN UPDATE website_campaign_state SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER campaign_budget_order_revision AFTER UPDATE OF status,payment_state,reservation_status,reservation_deadline,proof_key ON orders WHEN EXISTS(SELECT 1 FROM website_campaign_budget_holds WHERE order_id=NEW.id) BEGIN UPDATE website_campaign_state SET revision=revision+1 WHERE id=1; END;
