-- Dedicated PAY-09 H2 database. Each HTTP request commits its own transaction.
DELETE FROM admin_audit_logs;
DELETE FROM booking_status_history;
DELETE FROM refunds;
DELETE FROM booking_refund_accounts;
DELETE FROM payment_transactions;
DELETE FROM bookings;
DELETE FROM services;
DELETE FROM categories;
DELETE FROM provider_profiles;
DELETE FROM provider_applications;
DELETE FROM accounts;
DELETE FROM email_identities;

INSERT INTO email_identities (email, account_type, created_at, updated_at) VALUES
    ('customer@pay09.test', 'CUSTOMER', now(), now()), ('other@pay09.test', 'CUSTOMER', now(), now()),
    ('admin@pay09.test', 'ADMIN', now(), now()), ('second-admin@pay09.test', 'ADMIN', now(), now()),
    ('provider@pay09.test', 'PROVIDER', now(), now());

INSERT INTO accounts (id, email, account_type, password_hash, display_name, status, email_verified_at,
                      must_change_password, created_at, updated_at)
SELECT CASE email WHEN 'customer@pay09.test' THEN 1 WHEN 'other@pay09.test' THEN 2
                  WHEN 'admin@pay09.test' THEN 3 WHEN 'second-admin@pay09.test' THEN 4 ELSE 5 END,
       email, account_type, 'test', email, 'ACTIVE', now(), false, now(), now()
FROM email_identities;

INSERT INTO provider_applications (id, email, applicant_name, phone, business_name, city, description, document_url,
                                   status, created_at, updated_at)
VALUES (1, 'provider@pay09.test', 'Provider', '0900000000', 'Provider', 'HN', 'Test', 'test', 'APPROVED', now(), now());
INSERT INTO provider_profiles (account_id, application_id, business_name, city, is_visible, bank_verification_status, created_at, updated_at)
VALUES (5, 1, 'Provider', 'HN', true, 'NOT_PROVIDED', now(), now());
INSERT INTO categories (id, name, slug, sort_order, is_active, created_at, updated_at)
VALUES (1, 'Test', 'test', 0, true, now(), now());
INSERT INTO services (id, provider_id, category_id, title, description, base_price_vnd, duration_minutes, status, created_at, updated_at)
VALUES (1, 5, 1, 'Test', 'Test', 1000000, 60, 'PUBLISHED', now(), now());

INSERT INTO bookings (id, booking_code, client_request_key, customer_id, provider_id, service_id, service_title_snapshot,
    duration_minutes_snapshot, recipient_name, recipient_phone, address_line, city, starts_at, ends_at, status,
    request_expires_at, total_amount_vnd, deposit_percent, deposit_amount_vnd, balance_amount_vnd, platform_fee_percent,
    cancel_cutoff_minutes, early_refund_percent, late_refund_percent, provider_refund_percent, system_refund_percent,
    settlement_status, version, created_at, updated_at)
SELECT id, concat('PAY09-', id), random_uuid(), 1, 5, 1, 'Test', 60, 'Customer', '0900000000', 'Test', 'HN',
    dateadd('hour', 4, now()), dateadd('hour', 5, now()), 'CONFIRMED', now(), 1000000, 30, 300000, 700000, 20,
    30, 50, 0, 100, 100, 'DRAFT', 0, now(), now()
FROM (VALUES (10), (20)) AS fixture(id);

INSERT INTO payment_transactions (id, booking_id, kind, processor, merchant_reference, client_request_key,
    expected_amount_vnd, received_amount_vnd, status, allocation_status, refund_due_vnd, succeeded_at, created_at, updated_at)
SELECT id, id, 'DEPOSIT', 'VNPAY', concat('PAY-', id), random_uuid(), 300000, 300000, 'SUCCEEDED', 'APPLIED', 0,
       now(), now(), now() FROM bookings;
