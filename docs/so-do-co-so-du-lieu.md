# Nestify — Sơ đồ Cơ sở dữ liệu (Physical Database Schema)

**Hệ quản trị CSDL:** PostgreSQL  
**ORM / Ánh xạ:** Spring Data JPA / Hibernate 7 (Java 21, Spring Boot 4)  
**Tổng số bảng vật lý:** **26 bảng** *(tách thành **3 sơ đồ phân hệ** kích thước lớn, tối đa 3–4 bảng theo chiều ngang để hiển thị chữ to, rõ nét trên Markdown, báo cáo A4 và slide)*

---

## 1. Tổng quan Kiến trúc & Cách chia 3 Sơ đồ CSDL

Để dễ quan sát và chèn vào báo cáo mà không bị co nhỏ chữ, toàn bộ **26 bảng vật lý** của hệ thống **Nestify** được chia thành **3 sơ đồ độc lập, cân đối** theo đúng luồng nghiệp vụ:

| Sơ đồ | Tên cụm phân hệ | Số bảng | Danh sách bảng trong sơ đồ |
| :---: | :--- | :---: | :--- |
| **Sơ đồ 1** | **Định danh, Tài khoản & Nhà cung cấp** | **9 bảng** | `email_identities`, `accounts`, `refresh_tokens`, `email_challenges`, `customer_addresses`, `provider_applications`, `provider_profiles`, `provider_availability`, `customer_favorite_providers` |
| **Sơ đồ 2** | **Danh mục Dịch vụ, Đặt lịch & Thanh toán Tài chính** | **11 bảng** | `categories`, `services`, `service_images`, `customer_favorite_services`, `bookings`, `booking_status_history`, `booking_refund_accounts`, `payment_transactions`, `payouts`, `refunds`, `gateway_events` |
| **Sơ đồ 3** | **Đánh giá, Khiếu nại, Nhắn tin, Thông báo & Nhật ký Admin** | **6 bảng** *(+2 bảng cầu nối)* | `reviews`, `complaints`, `conversations`, `messages`, `notifications`, `admin_audit_logs` *(tham chiếu `accounts`, `bookings`)* |

### Quy ước kiểu dữ liệu vật lý trên sơ đồ
- **Khóa & Chỉ mục:** `PK` (Khóa chính), `FK` (Khóa ngoại), `UK` (Ràng buộc duy nhất `UNIQUE`).
- **Kiểu dữ liệu PostgreSQL:** `BIGINT` (ID tự tăng & tiền tệ `*_vnd`), `INTEGER` (phút, tỷ lệ `%` từ `0..100`, điểm sao `1..5`), `TIMESTAMPTZ` (thời gian chuẩn UTC), `VARCHAR_N` (tương ứng `VARCHAR(N)`), `TEXT`, `BOOLEAN`, `UUID`, `JSONB`.

---

## 2. Sơ đồ CSDL 1 — Định danh, Tài khoản, Hồ sơ Nhà cung cấp & Lịch làm việc (9 Bảng)

Phân hệ này quản lý định danh email duy nhất toàn hệ thống, tài khoản 3 vai trò (`CUSTOMER`, `PROVIDER`, `ADMIN`), phiên `JWT Refresh Token`, mã xác thực `OTP`, sổ địa chỉ khách hàng, quy trình xét duyệt hồ sơ đối tác, hồ sơ Nhà cung cấp (dùng chung khóa chính `account_id`), khung lịch rảnh/bận và danh sách thợ yêu thích.

```mermaid
%%{init: {"er": {"fontSize": 14, "entityPadding": 14}}}%%
erDiagram
    email_identities {
        VARCHAR_254 email PK
        VARCHAR_30 account_type UK
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    accounts {
        BIGINT id PK
        VARCHAR_254 email FK,UK
        VARCHAR_30 account_type FK
        TEXT password_hash
        VARCHAR_150 display_name
        VARCHAR_32 phone
        VARCHAR_30 status
        TIMESTAMPTZ email_verified_at
        BOOLEAN must_change_password
        TIMESTAMPTZ last_login_at
        TIMESTAMPTZ suspended_at
        TEXT suspension_reason
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    refresh_tokens {
        UUID id PK
        BIGINT account_id FK
        UUID family_id
        VARCHAR_64 token_hash UK
        TIMESTAMPTZ expires_at
        TIMESTAMPTZ used_at
        TIMESTAMPTZ revoked_at
        TIMESTAMPTZ created_at
    }

    customer_addresses {
        BIGINT id PK
        BIGINT customer_id FK
        VARCHAR_100 label
        VARCHAR_150 recipient_name
        VARCHAR_32 recipient_phone
        TEXT address_line
        VARCHAR_150 ward
        VARCHAR_150 city
        TEXT instructions
        BOOLEAN is_default
        TIMESTAMPTZ archived_at
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    provider_applications {
        BIGINT id PK
        VARCHAR_254 email
        VARCHAR_150 applicant_name
        VARCHAR_32 phone
        VARCHAR_200 business_name
        VARCHAR_150 city
        TEXT description
        TEXT document_url
        VARCHAR_30 status
        TIMESTAMPTZ email_verified_at
        BIGINT decided_by_admin_id FK
        TIMESTAMPTZ decided_at
        TEXT rejection_reason
        VARCHAR_16 credentials_email_status
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    email_challenges {
        BIGINT id PK
        VARCHAR_254 email
        VARCHAR_40 purpose
        BIGINT account_id FK
        BIGINT provider_application_id FK
        TEXT code_hash
        VARCHAR_64 registration_token_hash
        TIMESTAMPTZ expires_at
        TIMESTAMPTZ sent_at
        TIMESTAMPTZ consumed_at
        TIMESTAMPTZ invalidated_at
        INTEGER attempt_count
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    provider_profiles {
        BIGINT account_id PK,FK
        BIGINT application_id FK,UK
        VARCHAR_200 business_name
        TEXT bio
        VARCHAR_150 city
        TEXT address
        TEXT logo_url
        BOOLEAN is_visible
        VARCHAR_50 bank_code
        TEXT bank_account_number_encrypted
        VARCHAR_200 bank_account_holder_name
        VARCHAR_30 bank_verification_status
        BIGINT bank_verified_by_admin_id FK
        TIMESTAMPTZ bank_verified_at
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    provider_availability {
        BIGINT id PK
        BIGINT provider_id FK
        TIMESTAMPTZ starts_at
        TIMESTAMPTZ ends_at
        VARCHAR_20 state
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    customer_favorite_providers {
        BIGINT id PK
        BIGINT customer_id FK,UK
        BIGINT provider_id FK,UK
        TIMESTAMPTZ created_at
    }

    email_identities ||--o| accounts : "email, account_type"
    accounts ||--o{ refresh_tokens : "account_id"
    accounts ||--o{ customer_addresses : "customer_id"
    accounts |o--o{ provider_applications : "decided_by_admin_id"
    accounts |o--o{ email_challenges : "account_id"
    provider_applications |o--o{ email_challenges : "provider_application_id"
    accounts ||--o| provider_profiles : "account_id (MapsId)"
    provider_applications ||--o| provider_profiles : "application_id"
    provider_profiles ||--o{ provider_availability : "provider_id"
    provider_profiles ||--o{ customer_favorite_providers : "provider_id"
    accounts ||--o{ customer_favorite_providers : "customer_id"
```

> **Ghi chú miền giá trị & khóa ngoại bổ sung của Sơ đồ 1:**
> - `accounts.account_type`: `CUSTOMER | PROVIDER | ADMIN`; `accounts.status`: `PENDING_EMAIL | ACTIVE | SUSPENDED`.
> - `provider_applications.status`: `PENDING_EMAIL | PENDING_REVIEW | APPROVED | REJECTED`.
> - `email_challenges.purpose`: `REGISTER_CUSTOMER | VERIFY_PROVIDER_APPLICATION | RESET_PASSWORD`.
> - `provider_profiles.bank_verified_by_admin_id` tham chiếu `accounts(id)` (Admin xác minh tài khoản ngân hàng NCC: `NOT_PROVIDED | PENDING | VERIFIED`).
> - `provider_availability.state`: `AVAILABLE` (lịch rảnh mở nhận đơn) hoặc `BLOCKED` (khóa lịch bận).

---

## 3. Sơ đồ CSDL 2 — Danh mục Dịch vụ, Đặt lịch & Thanh toán Tài chính (11 Bảng)

Phân hệ cốt lõi xử lý cây danh mục, gói dịch vụ, bộ ảnh dịch vụ, gói yêu thích, đơn đặt lịch trung tâm (`bookings`), lịch sử chuyển trạng thái (`booking_status_history`), giao dịch thanh toán VNPay 2 đợt (`DEPOSIT` 30% & `BALANCE` 70%), nhật ký sự kiện cổng thanh toán (`gateway_events`), tài khoản nhận hoàn tiền của khách, lệnh hoàn tiền (`refunds`) và lệnh chi trả doanh thu cho Nhà cung cấp (`payouts`).

```mermaid
%%{init: {"er": {"fontSize": 14, "entityPadding": 14}}}%%
erDiagram
    categories {
        BIGINT id PK
        BIGINT parent_id FK
        VARCHAR_150 name
        VARCHAR_180 slug UK
        TEXT description
        VARCHAR_100 icon_name
        INTEGER sort_order
        BOOLEAN is_active
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    services {
        BIGINT id PK
        BIGINT provider_id FK
        BIGINT category_id FK
        VARCHAR_200 title
        TEXT description
        BIGINT base_price_vnd
        INTEGER duration_minutes
        VARCHAR_20 status
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    service_images {
        BIGINT id PK
        BIGINT service_id FK
        TEXT image_url
        VARCHAR_250 alt_text
        INTEGER sort_order
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    customer_favorite_services {
        BIGINT id PK
        BIGINT customer_id FK,UK
        BIGINT service_id FK,UK
        TIMESTAMPTZ created_at
    }

    bookings {
        BIGINT id PK
        VARCHAR_40 booking_code UK
        UUID client_request_key
        BIGINT customer_id FK
        BIGINT provider_id FK
        BIGINT service_id FK
        BIGINT address_id FK
        VARCHAR_200 service_title_snapshot
        INTEGER duration_minutes_snapshot
        TIMESTAMPTZ starts_at
        TIMESTAMPTZ ends_at
        VARCHAR_30 status
        TIMESTAMPTZ request_expires_at
        TIMESTAMPTZ deposit_due_at
        TIMESTAMPTZ balance_due_at
        BIGINT total_amount_vnd
        BIGINT deposit_amount_vnd
        BIGINT balance_amount_vnd
        BIGINT gross_collected_vnd
        BIGINT refunded_vnd
        BIGINT provider_due_vnd
        VARCHAR_20 settlement_status
        BIGINT version
        TIMESTAMPTZ created_at
    }

    booking_status_history {
        BIGINT id PK
        BIGINT booking_id FK
        VARCHAR_30 from_status
        VARCHAR_30 to_status
        VARCHAR_20 actor_type
        BIGINT actor_account_id FK
        VARCHAR_50 reason_code
        TEXT note
        TIMESTAMPTZ created_at
    }

    booking_refund_accounts {
        BIGINT booking_id PK,FK
        VARCHAR_100 bank_name
        TEXT account_number_encrypted
        VARCHAR_150 account_holder_name
        BIGINT submitted_by_customer_id FK
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    payouts {
        BIGINT id PK
        BIGINT booking_id FK
        BIGINT provider_id FK
        VARCHAR_100 merchant_transfer_reference UK
        VARCHAR_64 transfer_channel_key
        VARCHAR_150 external_transfer_reference
        VARCHAR_50 bank_code_snapshot
        TEXT bank_account_number_encrypted_snapshot
        VARCHAR_200 bank_account_holder_name_snapshot
        BIGINT amount_vnd
        BIGINT settled_amount_vnd
        BIGINT processing_fee_vnd
        VARCHAR_20 status
        BIGINT approved_by_admin_id FK
        BIGINT verified_by_admin_id FK
        TIMESTAMPTZ settled_at
        TEXT receipt_url
    }

    payment_transactions {
        BIGINT id PK
        BIGINT booking_id FK
        VARCHAR_20 kind
        VARCHAR_30 processor
        VARCHAR_100 merchant_reference UK
        VARCHAR_150 external_transaction_id
        UUID client_request_key
        BIGINT expected_amount_vnd
        BIGINT received_amount_vnd
        BIGINT processing_fee_vnd
        VARCHAR_20 status
        VARCHAR_25 allocation_status
        BIGINT refund_due_vnd
        VARCHAR_30 refund_reason
        TIMESTAMPTZ succeeded_at
        TIMESTAMPTZ expires_at
    }

    refunds {
        BIGINT id PK
        BIGINT payment_transaction_id FK
        VARCHAR_30 processor
        VARCHAR_100 merchant_refund_reference UK
        VARCHAR_150 external_refund_id
        BIGINT amount_vnd
        BIGINT settled_amount_vnd
        VARCHAR_20 status
        BIGINT processing_fee_vnd
        TIMESTAMPTZ requested_at
        TIMESTAMPTZ settled_at
        BIGINT processed_by_admin_id FK
        VARCHAR_100 bank_name_snapshot
        TEXT bank_account_number_encrypted_snapshot
        VARCHAR_150 bank_account_holder_name_snapshot
    }

    gateway_events {
        BIGINT id PK
        VARCHAR_30 processor UK
        VARCHAR_200 event_key UK
        VARCHAR_20 event_type
        BIGINT payment_transaction_id FK
        BIGINT refund_id FK
        VARCHAR_150 merchant_reference
        JSONB verified_payload
        VARCHAR_20 processing_status
        TIMESTAMPTZ received_at
        TIMESTAMPTZ processed_at
    }

    categories |o--o{ categories : "parent_id"
    categories ||--o{ services : "category_id"
    services ||--o{ service_images : "service_id"
    services ||--o{ customer_favorite_services : "service_id"
    services ||--o{ bookings : "service_id"
    bookings ||--|{ booking_status_history : "booking_id"
    bookings ||--o| booking_refund_accounts : "booking_id (MapsId)"
    bookings ||--o{ payouts : "booking_id"
    bookings ||--o{ payment_transactions : "booking_id"
    payment_transactions ||--o{ refunds : "payment_transaction_id"
    payment_transactions |o--o{ gateway_events : "payment_transaction_id"
    refunds |o--o{ gateway_events : "refund_id"
```

### Bảng mở rộng đầy đủ các nhóm cột Snapshot & Đối soát của bảng `bookings` (Tổng 53 cột)

Để khung hình `bookings` trên sơ đồ cân đối và dễ đọc, các cột *snapshot* địa chỉ, chính sách hoàn tiền và thông tin kết thúc/đối soát đơn được liệt kê chi tiết tại bảng dưới đây:

| Nhóm cột trong `bookings` | Các cột vật lý còn lại & Kiểu dữ liệu | Ý nghĩa kỹ thuật |
| :--- | :--- | :--- |
| **Snapshot Địa chỉ nhận dịch vụ** | `recipient_name VARCHAR(150)`, `recipient_phone VARCHAR(32)`, `address_line TEXT`, `ward VARCHAR(150)`, `city VARCHAR(150)`, `address_instructions TEXT`, `customer_note TEXT` | Giữ nguyên địa chỉ và ghi chú tại thời điểm đặt đơn ngay cả khi khách sửa/xóa sổ địa chỉ `customer_addresses`. |
| **Mốc thời gian tiến độ** | `accepted_at TIMESTAMPTZ`, `started_at TIMESTAMPTZ`, `completed_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | Lưu thời điểm NCC nhận đơn, bắt đầu làm việc, hoàn thành dịch vụ. |
| **Snapshot Tỷ lệ & Chính sách hoàn cọc** | `deposit_percent INT` (30), `platform_fee_percent INT` (20), `full_refund_cutoff_minutes INT`, `full_refund_percent INT` (100), `cancel_cutoff_minutes INT`, `early_refund_percent INT`, `late_refund_percent INT`, `provider_refund_percent INT` (100), `system_refund_percent INT` (100) | Đóng băng toàn bộ tham số chính sách tại lúc tạo đơn để thay đổi cấu hình hệ thống về sau không làm sai lệch đơn cũ. |
| **Thông tin Hủy / Từ chối / Hết hạn** | `termination_kind VARCHAR(20)`, `termination_actor_type VARCHAR(20)`, `terminated_by_account_id BIGINT FK -> accounts`, `termination_reason_code VARCHAR(40)`, `termination_reason TEXT`, `terminated_at TIMESTAMPTZ`, `refund_percent INT` | Ghi rõ ai kết thúc đơn (`CUSTOMER`, `PROVIDER`, `ADMIN`, `SYSTEM`) và tỷ lệ hoàn cọc được áp dụng. |
| **Đối soát Tài chính bổ sung** | `net_retained_vnd BIGINT`, `platform_fee_vnd BIGINT`, `settlement_note TEXT`, `settled_at TIMESTAMPTZ`, `settled_by_admin_id BIGINT FK -> accounts` | Công thức bất biến: `net_retained_vnd = gross_collected_vnd - refunded_vnd = platform_fee_vnd + provider_due_vnd`. |

> **Liên kết khóa ngoại từ Sơ đồ 2 sang Sơ đồ 1:**
> - Tham chiếu `provider_profiles(account_id)`: `services.provider_id`, `bookings.provider_id`, `payouts.provider_id`.
> - Tham chiếu `customer_addresses(id)`: `bookings.address_id` (nullable).
> - Tham chiếu `accounts(id)`: `customer_favorite_services.customer_id`, `bookings.customer_id`, `booking_status_history.actor_account_id`, `booking_refund_accounts.submitted_by_customer_id`, `refunds.processed_by_admin_id`, `payouts.approved_by_admin_id`, `payouts.verified_by_admin_id`.

---

## 4. Sơ đồ CSDL 3 — Đánh giá, Khiếu nại, Trò chuyện, Thông báo & Nhật ký Admin (6 Bảng chính)

Phân hệ hậu mãi, tương tác thời gian thực và giám sát vận hành: đánh giá sau hoàn thành đơn (`reviews`), phiếu khiếu nại/hỗ trợ (`complaints`), phòng chat trực tiếp với NCC hoặc phòng chat hỗ trợ khiếu nại (`conversations` & `messages`), thông báo realtime qua WebSocket (`notifications`) và nhật ký kiểm toán quản trị viên (`admin_audit_logs`). Hai bảng `accounts` và `bookings` được vẽ dạng hộp cầu nối khóa chính để thấy rõ luồng liên kết với Sơ đồ 1 và Sơ đồ 2.

```mermaid
%%{init: {"er": {"fontSize": 14, "entityPadding": 14}}}%%
erDiagram
    accounts {
        BIGINT id PK
        VARCHAR_254 email UK
        VARCHAR_30 account_type
        VARCHAR_150 display_name
    }

    bookings {
        BIGINT id PK
        VARCHAR_40 booking_code UK
        BIGINT customer_id FK
        BIGINT provider_id FK
        VARCHAR_30 status
    }

    notifications {
        BIGINT id PK
        BIGINT recipient_account_id FK
        VARCHAR_50 type
        VARCHAR_180 title
        VARCHAR_500 body
        VARCHAR_255 link_url
        VARCHAR_40 entity_type
        BIGINT entity_id
        TIMESTAMPTZ read_at
        TIMESTAMPTZ created_at
    }

    admin_audit_logs {
        BIGINT id PK
        BIGINT admin_id FK
        VARCHAR_80 action
        VARCHAR_80 entity_type
        VARCHAR_100 entity_id
        TEXT reason
        JSONB changes
        TIMESTAMPTZ created_at
    }

    reviews {
        BIGINT id PK
        BIGINT booking_id FK,UK
        INTEGER rating
        TEXT comment
        VARCHAR_20 status
        BIGINT hidden_by_admin_id FK
        TIMESTAMPTZ hidden_at
        TEXT hidden_reason
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    complaints {
        BIGINT id PK
        BIGINT customer_id FK
        BIGINT booking_id FK
        BIGINT assigned_admin_id FK
        VARCHAR_20 category
        VARCHAR_200 subject
        TEXT description
        TEXT evidence_urls
        VARCHAR_20 status
        TEXT resolution
        TIMESTAMPTZ resolved_at
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    conversations {
        BIGINT id PK
        VARCHAR_20 type
        BIGINT customer_id FK
        BIGINT provider_id FK
        BIGINT complaint_id FK,UK
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    messages {
        BIGINT id PK
        BIGINT conversation_id FK
        BIGINT sender_id FK
        BIGINT booking_id FK
        TEXT body
        VARCHAR_500 attachment_url
        TIMESTAMPTZ read_at
        TIMESTAMPTZ created_at
    }

    accounts ||--o{ notifications : "recipient_account_id"
    accounts ||--o{ admin_audit_logs : "admin_id"
    accounts ||--o{ complaints : "customer_id"
    bookings ||--o| reviews : "booking_id"
    bookings |o--o{ complaints : "booking_id"
    complaints |o--o| conversations : "complaint_id"
    conversations ||--o{ messages : "conversation_id"
    accounts ||--o{ messages : "sender_id"
    bookings |o--o{ messages : "booking_id"
```

> **Ghi chú miền giá trị & khóa ngoại bổ sung của Sơ đồ 3:**
> - `reviews.rating`: `1..5`; `reviews.status`: `VISIBLE | HIDDEN` (`hidden_by_admin_id -> accounts.id`).
> - `complaints.category`: `PAYMENT | SERVICE | OTHER`; `complaints.status`: `OPEN | IN_REVIEW | RESOLVED | REJECTED` (`assigned_admin_id -> accounts.id`).
> - `conversations.type`: `PROVIDER` (chat giữa `customer_id -> accounts.id` và `provider_id -> provider_profiles.account_id`) hoặc `SUPPORT` (chat hỗ trợ gắn với `complaint_id -> complaints.id`).
> - `notifications` và `admin_audit_logs` sử dụng cặp liên kết đa hình `(entity_type, entity_id)` để trỏ linh hoạt tới `BOOKING`, `COMPLAINT`, `REFUND`, `PAYOUT`, `PROVIDER_APPLICATION`...

---

## 5. Tổng hợp Ràng buộc Toàn vẹn, Unique Constraints & Indexes Vật lý

### 5.1. Khóa Duy nhất (`UNIQUE`) và Chỉ mục (`INDEX`) quan trọng

| Bảng | Tên Constraint / Index | Cột áp dụng | Mục đích kỹ thuật |
| :--- | :--- | :--- | :--- |
| `email_identities` | `uk_email_identities_email_type` | `(email, account_type)` | Đảm bảo mỗi email chỉ gắn cố định với 1 vai trò trong hệ thống. |
| `accounts` | `accounts_email_key` | `(email)` | Định danh đăng nhập duy nhất toàn hệ thống. |
| `refresh_tokens` | `refresh_tokens_token_hash_key` | `(token_hash)` | Tra cứu nhanh và chống trùng mã băm refresh JWT. |
| `refresh_tokens` | `ix_refresh_tokens_family`, `ix_refresh_tokens_account` | `(family_id)`, `(account_id, revoked_at, expires_at)` | Thu hồi cả chuỗi token (*token family*) khi phát hiện reuse attack. |
| `provider_profiles` | `provider_profiles_application_id_key` | `(application_id)` | Mỗi hồ sơ đăng ký NCC được duyệt sinh ra tối đa 1 `provider_profiles`. |
| `categories` | `categories_slug_key` | `(slug)` | Đường dẫn thân thiện duy nhất cho danh mục dịch vụ. |
| `customer_favorite_services` | `uk_fav_customer_service` | `(customer_id, service_id)` | Một khách không lưu trùng cùng 1 gói dịch vụ yêu thích. |
| `customer_favorite_providers` | `uk_fav_customer_provider` | `(customer_id, provider_id)` | Một khách không lưu trùng cùng 1 nhà cung cấp quen. |
| `bookings` | `bookings_booking_code_key` | `(booking_code)` | Mã tra cứu đơn hiển thị `BK-YYYYMMDD-XXXXXX` duy nhất. |
| `payment_transactions` | `payment_transactions_merchant_reference_key` | `(merchant_reference)` | Mã tham chiếu giao dịch gửi sang VNPay (`vnp_TxnRef`) duy nhất. |
| `payment_transactions` | `uk_payment_transactions_booking_kind_client_key` | `(booking_id, kind, client_request_key)` | Chống tạo trùng lệnh thanh toán cọc / thanh toán 70% khi mạng chập chờn. |
| `gateway_events` | `uk_gateway_events_processor_event_key` | `(processor, event_key)` | Chống xử lý lặp IPN / Return / QueryDR từ cổng thanh toán. |
| `refunds` | `refunds_merchant_refund_reference_key`, `uk_refunds_processor_external_refund_id` | `(merchant_refund_reference)`, `(processor, external_refund_id)` | Định danh duy nhất từng lệnh hoàn tiền nội bộ và mã đối chiếu ngân hàng/cổng. |
| `payouts` | `payouts_merchant_transfer_reference_key` | `(merchant_transfer_reference)` | Chống chi trả trùng cho Nhà cung cấp. |
| `reviews` | `reviews_booking_id_key` | `(booking_id)` | Mỗi đơn hoàn thành chỉ được đánh giá tối đa 1 lần (`1–0..1`). |
| `notifications` | `idx_notifications_recipient_created`, `idx_notifications_recipient_read` | `(recipient_account_id, created_at)`, `(recipient_account_id, read_at)` | Tải nhanh danh sách chuông thông báo và đếm số thông báo chưa đọc. |

### 5.2. Các Ràng buộc Kiểm tra (`CHECK CONSTRAINTS`) nổi bật trong Code & SQL

- **`accounts`**:
  - `ck_accounts_active_verified`: Tài khoản ở trạng thái `ACTIVE` bắt buộc phải có `email_verified_at IS NOT NULL`.
  - `ck_accounts_suspended_details`: Tài khoản bị khóa `SUSPENDED` bắt buộc phải ghi nhận `suspended_at` và `suspension_reason`.
- **`refresh_tokens`**:
  - `ck_refresh_tokens_expiry`: `expires_at > created_at`.
- **`payment_transactions`** *(kết hợp `@CheckConstraint` & `db/manual/add_payment_constraints.sql`)*:
  - `expected_amount_vnd > 0`, `received_amount_vnd > 0` khi `status = 'SUCCEEDED'`, `refund_due_vnd <= received_amount_vnd`.
  - `allocation_status` chỉ tồn tại khi `status = 'SUCCEEDED'`; nếu `allocation_status = 'RETURN_REQUIRED'` (thanh toán trễ sau khi đơn hết hạn / thanh toán trùng) thì bắt buộc `refund_due_vnd = received_amount_vnd` để hoàn trả đủ 100%.
  - Partial Unique Index trên PostgreSQL đảm bảo mỗi đơn chỉ có tối đa **1 giao dịch `DEPOSIT` hợp lệ (`APPLIED`)** và **1 giao dịch `BALANCE` hợp lệ (`APPLIED`)**.
- **`refunds`** *(kết hợp `@CheckConstraint` & `db/manual/add_refund_constraints.sql`)*:
  - `amount_vnd > 0`; chỉ khi `status = 'SUCCEEDED'` mới có `settled_amount_vnd` và `settled_at`.
- **`notifications`**:
  - `notifications_type_check`: Tự động đồng bộ khi khởi động qua `NotificationConstraintSyncRunner` để luôn khớp đầy đủ tập giá trị `NotificationType` (`BOOKING_CREATED`, `BOOKING_ACCEPTED`, `DEPOSIT_PAID`, `BOOKING_STARTED`, `BOOKING_COMPLETED`, `BOOKING_REJECTED`, `BOOKING_CANCELLED`, `BOOKING_EXPIRED`, `REVIEW_RECEIVED`, `COMPLAINT_REPLIED`, `COMPLAINT_RESOLVED`, `REFUND_SETTLED`).
