# CloudCart AI
Responsive React/TypeScript e-commerce portfolio prototype. Run `npm ci && npm run dev` or `npm run build`. It uses browser-local storage; the published version is static and not connected to the starter API. All orders, product data, payment methods, and map locations are simulated. The workspace selector is not authentication. No real card details, GPS, or personally identifiable details should be entered.

## Demo test
1. Search, filter, save a product, add it to cart, adjust quantity and use CLOUD10.
2. Checkout with fictional name/address and select demo payment. The order becomes visible in seller/admin/delivery views and stock decreases.
3. Seller/Orders: pack and ship. Admin/Orders: assign a delivery partner. Delivery partner/Deliveries: start delivery and manage route. Start/pause/reset simulation. At 100%, copy the demo order OTP from Customer/Orders, return to Delivery partner/Tracking and verify. The order is then Delivered.
4. Seller/Campaigns creates sponsored product placement; click its storefront offer to increment demo metrics. Pause it to hide the ad.
5. Seller/Products edits price and stock, or adds a sample product. Verify storefront changes and inventory alerts.
6. Compare up to three products; filter by price or availability; check a simulated postal PIN estimate. Save a fictional profile/address. Rule-based recommendations use cart, wishlist and order categories.
7. From Customer/Orders, cancel a confirmed/packed order or request a return after delivery. Seller/Admin Returns reviews the request; approval records a demo refund and restores stock. Download a text demo invoice. Buy again respects available stock.
8. Customer/Support creates a ticket; Admin/Support replies and resolves it. Notifications reflect orders, returns and support replies. A delivered demo product can receive a verified-purchase review.
9. Refresh to verify local storage persistence; prior v1 browser state is migrated in-place. To reset the demo, remove localStorage key cloudcart-ai-v1.

The additional workflows are browser-local demonstrations, not connected to the development API. For production, implement transaction-safe cancellation/return endpoints, a refund ledger, support/ticket permissions, a review entitlement check, notification read state, encrypted address storage, server-issued OTP with expiry/rate limiting, delivery assignment and authorized location ingestion. Never use a customer-visible OTP in production admin or driver APIs.
 
## Local API starter
Copy .env.example to .env, replace every placeholder with random values. Run:
```sh
docker compose up --build
curl http://localhost:3000/health
curl -H "Authorization: Bearer YOUR_DEV_TOKEN" http://localhost:3000/api/products
```
Web UI: http://localhost:8080. API: http://localhost:3000. MySQL initializes from database/schema.sql. The API starter implements product search, transactional demo order creation, status transitions and campaign creation. Socket.IO provides order rooms, status events and validated location relay. The frontend intentionally remains in demo mode. API uses one local dev token, not production authentication. Never deploy this dev-token API publicly.

## Production connection path
- Replace local state calls with authenticated fetch requests using React service hooks; use Cognito JWT and verify token/role/ownership in Express. Add customer, seller, driver and admin identities, order assignments, seller tenancy and per-order Socket.IO authorization. Store refresh tokens securely, never embed private credentials or API tokens in bundled JavaScript.
- Add inventory/product update, cart, campaign view/click endpoints, returns, rate limiting, validation, idempotency keys, order status audit, migrations and tests. Transactionally lock inventory, calculate amounts on the server, and only accept signed provider payment webhooks. Add Razorpay sandbox first; never collect card numbers directly.
- Socket.IO client: connect with authenticated token; join authorized order room; subscribe to order:status and delivery:location; use driver GPS with explicit consent only while assigned and delivering. Calculate ETA with real routing provider. Restrict location retention and access. Scale with Redis adapter and ALB WebSocket support.
- Run API containers on ECS/EC2 behind HTTPS ALB; MySQL on private RDS subnets, Secrets Manager, least-privilege IAM, security groups, encrypted snapshots, CloudWatch. Store images in S3. Set domain, CORS and TLS. These resources are not provisioned by this prototype.
- infrastructure/main.tf provisions only private S3 + CloudFront frontend hosting. Use a unique bucket name and AWS credentials. Review costs and terraform plan before apply:
```sh
cd infrastructure
terraform init
terraform plan -var bucket_name=YOUR_UNIQUE_BUCKET
terraform apply -var bucket_name=YOUR_UNIQUE_BUCKET
cd ..
npm ci && npm run build
aws s3 sync dist/ s3://YOUR_UNIQUE_BUCKET/
aws cloudfront create-invalidation --distribution-id YOUR_DISTRIBUTION_ID --paths '/*'
```
AWS resources may incur charges. Use AWS Budgets and destroy unused resources (empty bucket first).
- GitHub Actions checks frontend build, API syntax and Docker builds. For production add integration tests against MySQL, scan images, IAM OIDC to push to ECR, then controlled ECS deployment with rollback. Do not store permanent AWS keys in repository.
- Before going live implement monitoring, privacy, authorization tests, security review and payment reconciliation. Terraform and container builds are examples, not tested against a real AWS account.

## CloudCart Logistics (v3) — separate web applications
One deployment contains independent routing and interfaces for each app:
- Customer storefront: `/#/customer`
- Warehouse OS: `/#/warehouse`
- Rider Connect: `/#/delivery`
- Admin dashboard: `/#/admin`
- Seller dashboard: `/#/seller`

The customer storefront no longer exposes workspace switching or operations application links. Staff access their separate URLs directly. This navigation separation is not authorization; production role checks are still required.

Open the apps in separate tabs in the **same browser profile and origin**. State changes are persisted in localStorage and propagated through storage events. This is a demo, not a transactional multi-device server; multiple simultaneous writes may conflict. There is no production authentication, actual payments, cash handling, GPS collection, camera scanning, traffic routing, KYC/identity checks or emergency calling. Barcode scans are typed or use a generated demo code. OTP is demo-only. Do not enter real personal information. CSV import and small image uploads are browser-local.

### Walkthrough
1. Customer: add product to cart, checkout with demo PIN, name and address, choose demo COD if testing payment settlement.
2. Warehouse/Fulfillment: select order or start a pick wave. Choose the demo SKU or type the SKU, set quantity, verify picking for every item. Complete picking, verify packing for every item, seal parcel, download label.
3. Warehouse/Dispatch: select packed parcel, choose online approved rider, release to rider. Warehouse/Riders shows approval and availability.
4. Rider/Jobs: select assigned rider, go online if approved, accept task, scan exact package code (Use demo pickup label), verify pickup.
5. Rider/Route: start simulated navigation. Open customer Orders/Track in another tab to see progress and delivery notifications. At arrival customer provides the demo OTP; rider verifies it and confirms demo COD if applicable. Customer and rider can send order-specific demo chat messages.
6. For failed delivery, select reason in Rider/Route; Warehouse/Dispatch can reschedule, or mark RTO and receive the returned parcel. Receiving RTO restores available stock.
7. Rider/Earnings & COD: request settlement of collected demo COD. Warehouse/Riders confirms receipt. Download demo payout statement. No money is transferred.
8. Warehouse/Catalog: create SKU, variant, bin, handling/expiry/weight metadata, upload small demo product photo or CSV batch. Warehouse/Receiving & audit: log PO receipt, count available units, record damage. The storefront updates stock.
9. Rider/Profile: go offline, submit synthetic vehicle/zone/checklist, approve in Warehouse/Riders, then go online. Rider/Help submits issue; Warehouse/Logistics support resolves it.

### Production service contract
The optional `database/logistics-schema.sql` is a proposed migration for the Node/MySQL starter, not executed in the deployed prototype. In production use authenticated, separately deployed React apps (e.g. store, warehouse and rider subdomains), a shared API and MySQL transaction isolation:
- GET /api/warehouse/fulfillment; POST /api/warehouse/orders/:id/scan; POST /api/warehouse/orders/:id/pack; POST /api/warehouse/orders/:id/dispatch
- POST /api/warehouse/stock/movements; POST /api/warehouse/catalog/import; PATCH /api/warehouse/riders/:id/approval
- GET /api/rider/assignments; POST /api/rider/assignments/:id/accept; POST /api/rider/assignments/:id/pickup; POST /api/rider/assignments/:id/location; POST /api/rider/assignments/:id/proof; POST /api/rider/assignments/:id/fail
- POST /api/rider/settlements; POST /api/warehouse/settlements/:id/confirm; POST /api/delivery/:id/messages
- Socket.IO authenticated rooms: stock:changed, fulfillment:changed, delivery:location, delivery:status, rider:assignment, delivery:message. On each event have clients fetch authoritative snapshots. Use Redis adapter for multiple replicas.
- Transactionally reserve available SKU units on checkout; barcode scans with idempotency keys validate exact quantity and assigned task. Dispatch only when pack counts match; state transition checks guard single assignment. Verify OTP server-side with expiry, attempt limits and hashed codes; never expose the OTP to the rider. Restrict location sharing to active deliveries with consent and retention rules. Use a mapping provider and genuine route optimization only with approved credentials. Production KYC requires a protected identity provider, not document collection in localStorage. Implement real push, masked calls, payment verification, tax and invoice generation, payouts, returns inspection, camera barcode decoding, signatures/POD images, FIFO/FEFO and carrier integrations separately.
- AWS: host each frontend on S3 + CloudFront and shared Node/Socket.IO service on ECS/ALB in VPC; use RDS MySQL, Secrets Manager, Redis, S3 private encrypted proof images, SNS/notifications, monitoring and role-specific authorization. Extend Terraform/GitHub Actions with separate build targets. Existing Terraform provisions frontend hosting only. Do not provision without reviewing charges.

### Smoke test
```sh
npx esbuild tests/logistics-smoke.tsx --bundle --platform=node --format=cjs --loader:.css=empty --outfile=/tmp/cloudcart-logistics-smoke.cjs
node /tmp/cloudcart-logistics-smoke.cjs
npm run build
```

## v4 — Multi-seller marketplace

Customer shopping remains separate from the operational portals. Open the Seller Central link in the customer account menu or go directly to `#/seller`. Admin approvals are at `#/admin`, and the inbound/return inspection workspace is at `#/warehouse`. Existing rider dispatch remains at `#/delivery`.

### End-to-end demo
1. Seller Central: register a fictional business, pickup address and references such as `DEMO-TAX-001`, `DEMO-BUSINESS-001` and `DEMO-BANK-001`. Never enter real personal, tax, identity or bank data.
2. Admin → Marketplace approvals: approve the seller. Seller then registers a unique brand, optionally adding a small demo logo and authorization reference. Admin approves the brand.
3. Seller → Products: create a listing with variant, price/MRP, weight, dimensions and image. Review estimated net earnings. Admin approves the listing. It is not customer-visible until accepted stock is received.
4. Seller → Inbound: request carton shipment, download the Code 39 carton label. Warehouse → Seller inbound & returns: type/scan the matching carton code, enter accepted and damaged quantities and storage bin, and complete QC. Accepted units alone go into seller-tagged available stock.
5. Place an order on the storefront. The warehouse picks and verifies each seller SKU, optionally notes seller-branded inserts, seals the parcel and downloads its label. Existing rider dispatch and simulated OTP delivery then apply. The customer can download an itemized merchant invoice (demo, not a tax-valid invoice).
6. Seller → Orders and payouts: see order progress, stock, reviews and ledger entries. The demo charges 10% commission, ₹15 packing and ₹30 delivery per unit, with discounts allocated at checkout. Delivery confirmation, COD reconciliation if relevant, the seven-day sample return window, and return status govern settlement eligibility. In Admin → Marketplace approvals, advance the demo clock and process eligible settlements. These are simulated ledger events, not bank transfers.
7. Customer requests a return. Admin reviews it. Warehouse inspects third-party stock, marking it sellable, damaged or return-to-seller. Only inspected sellable units re-enter inventory; the seller ledger records holds, voids or reversal requirements as appropriate.

### Code layout and verification
- `src/marketplace/model.ts`: state, ownership checks, verification, QC and integer-paise settlement calculations.
- `src/marketplace/MarketplaceApp.tsx`: seller, marketplace administration and warehouse QC interfaces.
- `src/marketplace/barcode.ts`: printable demo carton barcode.
- `tests/marketplace-smoke.tsx`: approval, visibility, receipt, margin, settlement, returns and component smoke checks.

```sh
npx esbuild tests/marketplace-smoke.tsx --bundle --platform=node --format=cjs --loader:.css=empty --outfile=/tmp/cloudcart-marketplace-smoke.cjs
node /tmp/cloudcart-marketplace-smoke.cjs
npx esbuild tests/logistics-smoke.tsx --bundle --platform=node --format=cjs --loader:.css=empty --outfile=/tmp/cloudcart-logistics-smoke.cjs
node /tmp/cloudcart-logistics-smoke.cjs
npm run build
```

### Real integration path
This is a localStorage prototype, not an authenticated, concurrent marketplace. Its role URLs are not security boundaries. The optional `database/marketplace-schema.sql` is a design migration for the existing Node/MySQL starter, not a connected service. Implement server-side RBAC and seller ownership checks, unique brand/SKU constraints, transactionally reserved stock and idempotent QC and return mutations before enabling multi-device use. Add private encrypted object storage with signed uploads, KYC vendor verification, validated tax and legal invoice generation, tokenized payout onboarding, verified payment/COD webhooks and authenticated Socket.IO events. Use an immutable audited financial ledger and a scheduled, idempotent settlement job with verified reversal handling. Store amounts as integer paise. Never accept client-entered approval, settlement or stock state as authoritative. Use RDS MySQL, private S3, Secrets Manager and ECS/ALB, with IAM-scoped services, monitoring and existing Docker/Terraform/CI scaffolding. The demo does not perform any of these real external integrations.
