-- ==============================================================================
-- Nestify Demo Seed Data (Idempotent)
-- Password cho ca 3 tai khoan: 12345678
-- ==============================================================================
BEGIN;

-- 1. Email identities (bat buoc truoc khi insert vao bang accounts)
INSERT INTO email_identities (email, account_type, created_at, updated_at)
VALUES
    ('admin@nestify.vn',    'ADMIN',    NOW(), NOW()),
    ('provider@nestify.vn', 'PROVIDER', NOW(), NOW()),
    ('customer@nestify.vn', 'CUSTOMER', NOW(), NOW())
ON CONFLICT (email) DO NOTHING;

-- 2. 3 tai khoan cho 3 vai tro (password = 12345678)
INSERT INTO accounts (
    email, account_type, password_hash, display_name, phone,
    status, email_verified_at, must_change_password, created_at, updated_at
)
VALUES
    (
        'admin@nestify.vn',
        'ADMIN',
        '{bcrypt}$2a$10$uYEhFOEx0/5zTi0ygo6eXO.r3y1N.9ebQ6P0U0s9GmM9nSqHJ0Sm2',
        'Quản trị viên Nestify',
        '0901000001',
        'ACTIVE',
        NOW(),
        FALSE,
        NOW(),
        NOW()
    ),
    (
        'provider@nestify.vn',
        'PROVIDER',
        '{bcrypt}$2a$10$uYEhFOEx0/5zTi0ygo6eXO.r3y1N.9ebQ6P0U0s9GmM9nSqHJ0Sm2',
        'Nguyễn Minh Tuấn',
        '0902000002',
        'ACTIVE',
        NOW(),
        FALSE,
        NOW(),
        NOW()
    ),
    (
        'customer@nestify.vn',
        'CUSTOMER',
        '{bcrypt}$2a$10$uYEhFOEx0/5zTi0ygo6eXO.r3y1N.9ebQ6P0U0s9GmM9nSqHJ0Sm2',
        'Trần Thu Hà',
        '0903000003',
        'ACTIVE',
        NOW(),
        FALSE,
        NOW(),
        NOW()
    )
ON CONFLICT (email) DO NOTHING;

-- 3. Ho so dang ky NCC (da duyet) + ProviderProfile + Lich ranh
INSERT INTO provider_applications (
    email, applicant_name, phone, business_name, city, description, document_url,
    status, email_verified_at, decided_by_admin_id, decided_at,
    credentials_email_status, created_at, updated_at
)
SELECT
    'provider@nestify.vn',
    'Nguyễn Minh Tuấn',
    '0902000002',
    'Điện Lạnh & Vệ Sinh Bách Khoa',
    'Hà Nội',
    'Đội ngũ kỹ thuật viên hơn 5 năm kinh nghiệm bảo dưỡng điều hòa, sửa điện nước và tổng vệ sinh căn hộ tại Hà Nội.',
    'https://ngdinhthuy.duckdns.org/docs/demo-provider-license.pdf',
    'APPROVED',
    NOW(),
    (SELECT id FROM accounts WHERE email = 'admin@nestify.vn'),
    NOW(),
    'SENT',
    NOW(),
    NOW()
WHERE NOT EXISTS (
    SELECT 1 FROM provider_applications WHERE email = 'provider@nestify.vn'
);

INSERT INTO provider_profiles (
    account_id, application_id, business_name, bio, city, address,
    is_visible, bank_code, bank_account_holder_name, bank_verification_status,
    bank_verified_by_admin_id, bank_verified_at, created_at, updated_at
)
SELECT
    p.id,
    pa.id,
    'Điện Lạnh & Vệ Sinh Bách Khoa',
    'Chuyên vệ sinh điều hòa, dọn dẹp nhà cửa và sửa chữa điện nước dân dụng uy tín tại khu vực Hà Nội.',
    'Hà Nội',
    'Số 1 Đại Cồ Việt, Hai Bà Trưng, Hà Nội',
    TRUE,
    'VCB',
    'NGUYEN MINH TUAN',
    'VERIFIED',
    a.id,
    NOW(),
    NOW(),
    NOW()
FROM accounts p
JOIN provider_applications pa ON pa.email = 'provider@nestify.vn'
JOIN accounts a ON a.email = 'admin@nestify.vn'
WHERE p.email = 'provider@nestify.vn'
ON CONFLICT (account_id) DO NOTHING;

-- Lich ranh 5 ngay toi (08:00 - 17:00 gio VN = 01:00 - 10:00 UTC)
INSERT INTO provider_availability (provider_id, starts_at, ends_at, state, created_at, updated_at)
SELECT
    p.id,
    date_trunc('day', NOW() AT TIME ZONE 'UTC') + (d || ' days')::interval + interval '1 hour',
    date_trunc('day', NOW() AT TIME ZONE 'UTC') + (d || ' days')::interval + interval '10 hours',
    'AVAILABLE',
    NOW(),
    NOW()
FROM accounts p
CROSS JOIN generate_series(1, 5) AS d
WHERE p.email = 'provider@nestify.vn'
  AND NOT EXISTS (
      SELECT 1 FROM provider_availability av WHERE av.provider_id = p.id
  );

-- 4. Dia chi mac dinh cho khach hang
INSERT INTO customer_addresses (
    customer_id, label, recipient_name, recipient_phone,
    address_line, ward, city, instructions, is_default, created_at, updated_at
)
SELECT
    c.id,
    'Nhà riêng',
    'Trần Thu Hà',
    '0903000003',
    'Số 15 Lê Thanh Nghị, Hai Bà Trưng',
    'Bách Khoa',
    'Hà Nội',
    'Gọi điện trước 15 phút khi đến',
    TRUE,
    NOW(),
    NOW()
FROM accounts c
WHERE c.email = 'customer@nestify.vn'
  AND NOT EXISTS (
      SELECT 1 FROM customer_addresses ca WHERE ca.customer_id = c.id
  );

-- 5. 4 danh muc dich vu
INSERT INTO categories (name, slug, description, icon_name, sort_order, is_active, created_at, updated_at)
VALUES
    ('Dọn dẹp nhà cửa',         'don-dep-nha-cua',       'Tổng vệ sinh căn hộ, dọn nhà theo giờ chuyên nghiệp.', 'sparkles',   1, TRUE, NOW(), NOW()),
    ('Điện lạnh & Điều hòa',    'dien-lanh-dieu-hoa',    'Vệ sinh, nạp gas, bảo dưỡng điều hòa và máy giặt.',    'snowflake',  2, TRUE, NOW(), NOW()),
    ('Sửa chữa điện nước',      'sua-chua-dien-nuoc',    'Xử lý sự cố chập điện, rò rỉ nước, lắp đặt thiết bị.', 'wrench',     3, TRUE, NOW(), NOW()),
    ('Vệ sinh sofa & rèm cửa',  've-sinh-sofa-rem-cua',  'Giặt ghế sofa, thảm, rèm cửa bằng hơi nước nóng.',     'sofa',       4, TRUE, NOW(), NOW())
ON CONFLICT (slug) DO NOTHING;

-- 6. 4 dich vu dang cong khai (PUBLISHED) cua NCC
INSERT INTO services (
    provider_id, category_id, title, description,
    base_price_vnd, duration_minutes, status, created_at, updated_at
)
SELECT
    p.id,
    cat.id,
    s.title,
    s.description,
    s.base_price_vnd,
    s.duration_minutes,
    'PUBLISHED',
    NOW(),
    NOW()
FROM accounts p
JOIN (
    VALUES
        ('dien-lanh-dieu-hoa',   'Vệ sinh & bảo dưỡng điều hòa treo tường',
         'Vệ sinh dàn lạnh, dàn nóng, kiểm tra áp suất gas và khử khuẩn giúp máy làm lạnh sâu, tiết kiệm điện.', 250000, 90),
        ('don-dep-nha-cua',      'Tổng vệ sinh căn hộ chung cư (2–3 phòng ngủ)',
         'Làm sạch toàn diện phòng khách, bếp, nhà vệ sinh và phòng ngủ kèm đầy đủ dụng cụ, hóa chất an toàn.', 450000, 180),
        ('sua-chua-dien-nuoc',   'Sửa chữa chập điện, thay ổ cắm & aptomat tại nhà',
         'Kiểm tra đường dây, khắc phục sự cố mất điện cục bộ, thay thế ổ cắm, công tắc và aptomat chính hãng.', 200000, 60),
        ('ve-sinh-sofa-rem-cua', 'Giặt ghế sofa nỉ/da tận nơi bằng hơi nước nóng',
         'Hút bụi sâu, tẩy vết bẩn và diệt khuẩn bằng máy phun hút hơi nước nóng, khô nhanh trong 2 giờ.', 350000, 120)
) AS s(cat_slug, title, description, base_price_vnd, duration_minutes) ON TRUE
JOIN categories cat ON cat.slug = s.cat_slug
WHERE p.email = 'provider@nestify.vn'
  AND NOT EXISTS (
      SELECT 1 FROM services sv WHERE sv.provider_id = p.id AND sv.title = s.title
  );

COMMIT;
