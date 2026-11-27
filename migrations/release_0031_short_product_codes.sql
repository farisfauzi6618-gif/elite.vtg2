ALTER TABLE products ADD COLUMN public_number INTEGER CHECK(public_number IS NULL OR (typeof(public_number)='integer' AND public_number BETWEEN 1 AND 9007199254740991));
--> statement-breakpoint
CREATE UNIQUE INDEX idx_products_public_number ON products(public_number) WHERE public_number IS NOT NULL;
--> statement-breakpoint
CREATE TABLE product_code_counter(id INTEGER PRIMARY KEY CHECK(id=1),last_value INTEGER NOT NULL CHECK(typeof(last_value)='integer' AND last_value BETWEEN 0 AND 9007199254740991));
--> statement-breakpoint
INSERT INTO product_code_counter(id,last_value) SELECT 1,COUNT(*) FROM products;
--> statement-breakpoint
WITH ranked AS (SELECT id,row_number() OVER(ORDER BY created_at,id) AS number FROM products) UPDATE products SET public_number=(SELECT number FROM ranked WHERE ranked.id=products.id) WHERE public_number IS NULL;
--> statement-breakpoint
CREATE TRIGGER product_code_counter_no_reset BEFORE UPDATE ON product_code_counter WHEN NEW.id IS NOT OLD.id OR NEW.last_value IS NOT OLD.last_value+1 BEGIN SELECT RAISE(ABORT,'Product code counter must advance by one'); END;
--> statement-breakpoint
CREATE TRIGGER product_code_counter_no_replace BEFORE INSERT ON product_code_counter WHEN EXISTS(SELECT 1 FROM product_code_counter) BEGIN SELECT RAISE(ABORT,'Product code counter already exists'); END;
--> statement-breakpoint
CREATE TRIGGER product_code_counter_no_delete BEFORE DELETE ON product_code_counter BEGIN SELECT RAISE(ABORT,'Product code counter cannot be removed'); END;
--> statement-breakpoint
CREATE TRIGGER product_short_number_insert_guard BEFORE INSERT ON products WHEN NEW.public_number IS NOT NULL BEGIN SELECT RAISE(ABORT,'Product short code is allocated by the database'); END;
--> statement-breakpoint
CREATE TRIGGER product_short_number_immutable BEFORE UPDATE OF public_number ON products WHEN OLD.public_number IS NOT NULL AND NEW.public_number IS NOT OLD.public_number BEGIN SELECT RAISE(ABORT,'Issued product short code cannot change'); END;
--> statement-breakpoint
CREATE TRIGGER product_short_number_allocate AFTER INSERT ON products BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM product_code_counter WHERE id=1) THEN RAISE(ABORT,'Product code counter unavailable') END;
 UPDATE product_code_counter SET last_value=last_value+1 WHERE id=1;
 UPDATE products SET public_number=(SELECT last_value FROM product_code_counter WHERE id=1) WHERE id=NEW.id;
END;
