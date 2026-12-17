-- Additive, opt-in settings. Frozen Malaysia addresses and FX are stored in the
-- existing orders.shipping_json snapshot. Historical invoices stay unchanged.
ALTER TABLE settings ADD COLUMN malaysia_config TEXT;
