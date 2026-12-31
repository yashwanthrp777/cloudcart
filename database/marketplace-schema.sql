-- Proposed MySQL 8 migration; apply after schema.sql in a development database.
-- Production identities and sensitive document/bank data must live in protected
-- identity and payment services. Store only opaque provider references here.
CREATE TABLE IF NOT EXISTS marketplace_sellers (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  business_name VARCHAR(180) NOT NULL,
  contact_email VARCHAR(254) NOT NULL UNIQUE,
  pickup_address VARCHAR(500) NOT NULL,
  verification_reference VARCHAR(180),
  tax_reference VARCHAR(180),
  payout_reference VARCHAR(180),
  approval ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS marketplace_brands (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  seller_id BIGINT NOT NULL,
  brand_name VARCHAR(180) NOT NULL UNIQUE,
  logo_object_key VARCHAR(500),
  authorization_reference VARCHAR(180),
  approval ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  FOREIGN KEY(seller_id) REFERENCES marketplace_sellers(id)
);
CREATE TABLE IF NOT EXISTS marketplace_listings (
  product_id INT PRIMARY KEY,
  seller_id BIGINT NOT NULL,
  brand_id BIGINT NOT NULL,
  sku VARCHAR(100) NOT NULL UNIQUE,
  approval ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  FOREIGN KEY(product_id) REFERENCES products(id),
  FOREIGN KEY(seller_id) REFERENCES marketplace_sellers(id),
  FOREIGN KEY(brand_id) REFERENCES marketplace_brands(id)
);
CREATE TABLE IF NOT EXISTS marketplace_inbound (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  product_id INT NOT NULL,
  carton_code VARCHAR(100) NOT NULL UNIQUE,
  expected_units INT NOT NULL CHECK(expected_units > 0),
  accepted_units INT NOT NULL DEFAULT 0 CHECK(accepted_units >= 0),
  damaged_units INT NOT NULL DEFAULT 0 CHECK(damaged_units >= 0),
  bin_code VARCHAR(100),
  received_at TIMESTAMP NULL,
  CHECK(accepted_units + damaged_units <= expected_units),
  FOREIGN KEY(product_id) REFERENCES marketplace_listings(product_id)
);
CREATE TABLE IF NOT EXISTS marketplace_settlements (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  product_id INT NOT NULL,
  seller_id BIGINT NOT NULL,
  gross_paise BIGINT NOT NULL CHECK(gross_paise >= 0),
  commission_paise BIGINT NOT NULL CHECK(commission_paise >= 0),
  packing_paise BIGINT NOT NULL CHECK(packing_paise >= 0),
  delivery_paise BIGINT NOT NULL CHECK(delivery_paise >= 0),
  net_paise BIGINT NOT NULL CHECK(net_paise >= 0),
  status ENUM('held','eligible','settled','void','reversal_required') NOT NULL DEFAULT 'held',
  eligible_at TIMESTAMP NULL,
  provider_reference VARCHAR(180) UNIQUE,
  UNIQUE(order_id, product_id),
  FOREIGN KEY(order_id, product_id) REFERENCES order_items(order_id, product_id),
  FOREIGN KEY(seller_id) REFERENCES marketplace_sellers(id)
);
CREATE TABLE IF NOT EXISTS marketplace_returns (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  product_id INT NOT NULL,
  quantity INT NOT NULL CHECK(quantity > 0),
  disposition ENUM('pending','sellable','damaged','return_to_seller') NOT NULL DEFAULT 'pending',
  inspection_key VARCHAR(180) UNIQUE,
  inspected_at TIMESTAMP NULL,
  FOREIGN KEY(order_id,product_id) REFERENCES order_items(order_id,product_id)
);
-- Implement transaction and ownership checks in the API. This schema alone
-- does not enforce cross-table ownership or authorize staff actions.
