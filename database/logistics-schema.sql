-- Optional production-oriented logistics schema for the existing MySQL starter.
-- Apply only after schema.sql; not connected to the browser demo.
CREATE TABLE IF NOT EXISTS warehouse_hubs (
 id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(32) UNIQUE NOT NULL, name VARCHAR(120) NOT NULL
);
CREATE TABLE IF NOT EXISTS storage_bins (
 id INT AUTO_INCREMENT PRIMARY KEY, hub_id INT NOT NULL, zone VARCHAR(32), aisle VARCHAR(32), rack VARCHAR(32), shelf VARCHAR(32), bin_code VARCHAR(64) NOT NULL,
 UNIQUE(hub_id,bin_code), FOREIGN KEY(hub_id) REFERENCES warehouse_hubs(id)
);
CREATE TABLE IF NOT EXISTS product_skus (
 id INT AUTO_INCREMENT PRIMARY KEY, product_id INT NOT NULL, sku VARCHAR(100) UNIQUE NOT NULL, variant VARCHAR(100), weight_kg DECIMAL(10,3), dimensions VARCHAR(100), handling VARCHAR(50), expiry DATE, reorder_threshold INT NOT NULL DEFAULT 10,
 FOREIGN KEY(product_id) REFERENCES products(id)
);
CREATE TABLE IF NOT EXISTS warehouse_stock (
 sku_id INT NOT NULL, bin_id INT NOT NULL, available INT NOT NULL DEFAULT 0 CHECK(available>=0), reserved INT NOT NULL DEFAULT 0 CHECK(reserved>=0), damaged INT NOT NULL DEFAULT 0 CHECK(damaged>=0), returned INT NOT NULL DEFAULT 0 CHECK(returned>=0),
 PRIMARY KEY(sku_id,bin_id), FOREIGN KEY(sku_id) REFERENCES product_skus(id), FOREIGN KEY(bin_id) REFERENCES storage_bins(id)
);
CREATE TABLE IF NOT EXISTS stock_movements (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, sku_id INT NOT NULL, bin_id INT NOT NULL, movement VARCHAR(32) NOT NULL, delta INT NOT NULL, reference_id VARCHAR(100), actor_id VARCHAR(120), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(sku_id) REFERENCES product_skus(id), FOREIGN KEY(bin_id) REFERENCES storage_bins(id)
);
CREATE TABLE IF NOT EXISTS fulfillment_tasks (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, order_id INT NOT NULL, hub_id INT NOT NULL, state VARCHAR(32) NOT NULL DEFAULT 'confirmed', assigned_picker VARCHAR(120), wave_id VARCHAR(64), package_code VARCHAR(100) UNIQUE, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE(order_id), FOREIGN KEY(order_id) REFERENCES orders(id), FOREIGN KEY(hub_id) REFERENCES warehouse_hubs(id)
);
CREATE TABLE IF NOT EXISTS fulfillment_scans (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, task_id BIGINT NOT NULL, sku_id INT NOT NULL, scan_type VARCHAR(20) NOT NULL, qty INT NOT NULL CHECK(qty>0), scan_idempotency_key VARCHAR(100) UNIQUE NOT NULL, actor_id VARCHAR(120), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(task_id) REFERENCES fulfillment_tasks(id), FOREIGN KEY(sku_id) REFERENCES product_skus(id)
);
CREATE TABLE IF NOT EXISTS riders (
 id INT AUTO_INCREMENT PRIMARY KEY, auth_subject VARCHAR(190) UNIQUE NOT NULL, display_name VARCHAR(120), zone VARCHAR(100), vehicle VARCHAR(40), kyc_status VARCHAR(20) NOT NULL DEFAULT 'pending', online BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE TABLE IF NOT EXISTS rider_shifts (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, rider_id INT NOT NULL, started_at DATETIME NOT NULL, ended_at DATETIME, FOREIGN KEY(rider_id) REFERENCES riders(id)
);
CREATE TABLE IF NOT EXISTS delivery_assignments (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, order_id INT NOT NULL, rider_id INT NOT NULL, state VARCHAR(32) NOT NULL DEFAULT 'assigned', attempt_no INT NOT NULL DEFAULT 1, failure_reason VARCHAR(250), otp_hash VARCHAR(255), otp_expires_at DATETIME, otp_attempts INT NOT NULL DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(order_id) REFERENCES orders(id), FOREIGN KEY(rider_id) REFERENCES riders(id)
);
CREATE TABLE IF NOT EXISTS delivery_events (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, assignment_id BIGINT NOT NULL, event_type VARCHAR(32) NOT NULL, note VARCHAR(250), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(assignment_id) REFERENCES delivery_assignments(id)
);
CREATE TABLE IF NOT EXISTS delivery_location_samples (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, assignment_id BIGINT NOT NULL, latitude DECIMAL(9,6) NOT NULL, longitude DECIMAL(9,6) NOT NULL, sampled_at DATETIME NOT NULL, expires_at DATETIME NOT NULL,
 FOREIGN KEY(assignment_id) REFERENCES delivery_assignments(id), INDEX(expires_at)
);
CREATE TABLE IF NOT EXISTS delivery_messages (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, assignment_id BIGINT NOT NULL, sender_subject VARCHAR(190) NOT NULL, body VARCHAR(1000) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(assignment_id) REFERENCES delivery_assignments(id)
);
CREATE TABLE IF NOT EXISTS delivery_proofs (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, assignment_id BIGINT NOT NULL UNIQUE, method VARCHAR(30) NOT NULL, private_object_key VARCHAR(255), verified_at DATETIME NOT NULL,
 FOREIGN KEY(assignment_id) REFERENCES delivery_assignments(id)
);
CREATE TABLE IF NOT EXISTS cod_settlements (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, assignment_id BIGINT NOT NULL UNIQUE, amount DECIMAL(12,2) NOT NULL, status VARCHAR(30) NOT NULL DEFAULT 'collected', requested_at DATETIME, confirmed_at DATETIME, confirmed_by VARCHAR(120),
 FOREIGN KEY(assignment_id) REFERENCES delivery_assignments(id)
);
