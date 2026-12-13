CREATE TABLE customer_review_requests (
 order_id TEXT PRIMARY KEY REFERENCES orders(id),
 contact_consent INTEGER NOT NULL DEFAULT 0 CHECK(contact_consent IN (0,1)),
 contact_basis TEXT NOT NULL DEFAULT '',
 contact_recorded_at INTEGER,
 contact_recorded_by TEXT,
 delivered_at INTEGER,
 delivery_basis TEXT NOT NULL DEFAULT '',
 delivery_recorded_by TEXT,
 token_hash TEXT UNIQUE,
 requested_at INTEGER,
 expires_at INTEGER,
 revoked_at INTEGER,
 revision INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE customer_reviews (
 id TEXT PRIMARY KEY,
 order_id TEXT UNIQUE REFERENCES orders(id),
 source TEXT NOT NULL CHECK(source IN ('order','whatsapp','instagram')),
 display_name TEXT NOT NULL,
 comment TEXT NOT NULL DEFAULT '',
 rating INTEGER CHECK(rating IS NULL OR (typeof(rating)='integer' AND rating BETWEEN 1 AND 5)),
 reviewed_at INTEGER NOT NULL,
 publication_consent INTEGER NOT NULL DEFAULT 0 CHECK(publication_consent IN (0,1)),
 consent_at INTEGER,
 consent_basis TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','private','published','unpublished','rejected')),
 featured_position INTEGER CHECK(featured_position BETWEEN 1 AND 4),
 reply TEXT NOT NULL DEFAULT '',
 evidence_key TEXT,
 evidence_mime TEXT,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1,
 CHECK((source='order' AND order_id IS NOT NULL AND rating IS NOT NULL) OR (source!='order' AND order_id IS NULL)),
 CHECK(status!='published' OR publication_consent=1),
 CHECK(featured_position IS NULL OR status='published')
);
--> statement-breakpoint
CREATE INDEX idx_customer_reviews_public ON customer_reviews(reviewed_at DESC,id DESC) WHERE status='published' AND publication_consent=1;
--> statement-breakpoint
CREATE INDEX idx_customer_reviews_queue ON customer_reviews(status,created_at DESC,id DESC);
--> statement-breakpoint
CREATE UNIQUE INDEX idx_customer_reviews_featured ON customer_reviews(featured_position) WHERE featured_position IS NOT NULL;
--> statement-breakpoint
CREATE TABLE customer_review_audit (
 id TEXT PRIMARY KEY,
 review_id TEXT REFERENCES customer_reviews(id),
 order_id TEXT REFERENCES orders(id),
 action TEXT NOT NULL,
 actor TEXT NOT NULL,
 reason TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX idx_customer_review_audit_review ON customer_review_audit(review_id,created_at DESC);
