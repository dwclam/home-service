# Nestify — Sơ đồ Thực thể Liên kết (Entity-Relationship Diagram — ERD)

**Dự án:** Nestify — Nền tảng kết nối Dịch vụ Gia đình tại nhà  
**Phạm vi mô hình hóa:** **26 Tập thực thể (Entity Sets)** *(tách thành **3 Sơ đồ ERD Chân chim chi tiết** kích thước lớn, tối đa 3–4 thực thể theo chiều ngang để chữ hiển thị to, rõ nét)*  
**Tài liệu đối chiếu vật lý:** Xem thêm [Sơ đồ Cơ sở dữ liệu Vật lý](./so-do-co-so-du-lieu.md)

---

## 1. Phân loại 26 Tập thực thể & Tổ chức 3 Sơ đồ ERD

Theo lý thuyết Thiết kế Cơ sở dữ liệu, 26 thực thể của **Nestify** được phân loại theo bản chất tồn tại và chia thành **3 sơ đồ ERD cân đối**:

| Phân loại thực thể | Danh sách thực thể | Đặc điểm nhận diện |
| :--- | :--- | :--- |
| **1. Thực thể mạnh / Gốc (Strong Entities)** | `EMAIL_IDENTITY`, `ACCOUNT`, `CATEGORY`, `PROVIDER_APPLICATION` | Tồn tại độc lập, có khóa định danh riêng, là gốc tham chiếu của các luồng nghiệp vụ. |
| **2. Thực thể chuyên biệt hóa 1–1 (`@MapsId`)** | `PROVIDER_PROFILE`, `BOOKING_REFUND_ACCOUNT` | Quan hệ `1 — 0..1` chia sẻ trực tiếp khóa chính của thực thể cha (`ACCOUNT`, `BOOKING`). |
| **3. Thực thể kết hợp phân rã quan hệ `N–M`** | `CUSTOMER_FAVORITE_SERVICE`, `CUSTOMER_FAVORITE_PROVIDER` | Phân rã quan hệ nhiều – nhiều (`N — M`) thành hai quan hệ `1 — 0..N` kèm khóa duy nhất cặp. |
| **4. Thực thể giao dịch trung tâm** | `SERVICE`, `BOOKING`, `PAYMENT_TRANSACTION`, `REFUND`, `PAYOUT`, `COMPLAINT`, `CONVERSATION`, `REVIEW` | Biểu diễn vòng đời dịch vụ, đặt lịch, dòng tiền thu/hoàn/chi và tương tác hậu mãi. |
| **5. Thực thể phụ thuộc & Nhật ký** | `CUSTOMER_ADDRESS`, `PROVIDER_AVAILABILITY`, `SERVICE_IMAGE`, `BOOKING_STATUS_HISTORY`, `GATEWAY_EVENT`, `MESSAGE`, `NOTIFICATION`, `ADMIN_AUDIT_LOG`, `REFRESH_TOKEN`, `EMAIL_CHALLENGE` | Phụ thuộc ngữ nghĩa vào thực thể chủ hoặc ghi vết bất biến (*append-only*). |

### Ký hiệu Chân chim (Crow's Foot Notation) dùng trong 3 sơ đồ
- `||--||` : Một – Một bắt buộc (`1 — 1`)
- `||--o|` : Một – Không hoặc Một (`1 — 0..1`)
- `||--|{` : Một – Một hoặc Nhiều (`1 — 1..N`)
- `||--o{` : Một – Không hoặc Nhiều (`1 — 0..N`)
- `|o--o{` : Không hoặc Một – Không hoặc Nhiều (`0..1 — 0..N`)
- `|o--o|` : Không hoặc Một – Không hoặc Một (`0..1 — 0..1`)

---

## 2. Sơ đồ Khái niệm Cốt lõi (Core Conceptual ERD — Nhìn nhanh Luồng tổng thể)

Trước khi đi vào 3 sơ đồ chi tiết, sơ đồ khái niệm tinh gọn dưới đây (chỉ gồm **9 thực thể trọng tâm** và **3 mối liên kết hình thoi chính**) giúp hình dung nhanh bức tranh nghiệp vụ tổng thể của Nestify:

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 45, "rankSpacing": 55}}}%%
flowchart TD
    ACC["ACCOUNT<br/>(Khách hàng / NCC / Admin)"]
    PP("PROVIDER_PROFILE<br/>(Hồ sơ Nhà cung cấp)")
    CAT["CATEGORY<br/>(Danh mục)"]
    SVC["SERVICE<br/>(Gói dịch vụ)"]

    REL_FAV{"Yêu thích<br/>(N — M)"}
    REL_PROVIDE{"Đăng cung cấp<br/>(1 — N)"}
    REL_BOOK{"Đặt lịch dịch vụ"}

    BK["BOOKING<br/>(Đơn đặt lịch)"]
    PAY["PAYMENT_TRANSACTION<br/>(Thu cọc 30% & Thu 70%)"]
    POUT["PAYOUT<br/>(Chi trả 80% NCC)"]
    REF["REFUND<br/>(Hoàn tiền khách)"]
    AFTER["REVIEW / COMPLAINT / CHAT<br/>(Đánh giá, Khiếu nại & Nhắn tin)"]

    ACC -- "1..1 — 0..1" --> PP
    PP -- "1..1" --> REL_PROVIDE -- "0..N" --> SVC
    CAT -- "1..1 — 0..N" --> SVC
    ACC -- "0..N" --> REL_FAV -- "0..M" --> SVC

    ACC -- "1..1 (Khách đặt)" --> REL_BOOK
    PP -- "1..1 (NCC làm)" --> REL_BOOK
    SVC -- "1..1 (Gói chọn)" --> REL_BOOK
    REL_BOOK -- "0..N" --> BK

    BK -- "1..1 — 0..N" --> PAY
    PAY -- "1..1 — 0..N" --> REF
    BK -- "1..1 — 0..N" --> POUT
    BK -- "1..1 — 0..N" --> AFTER
```

---

## 3. Sơ đồ ERD 1 — Phân hệ Định danh, Tài khoản & Nhà cung cấp (9 Thực thể)

Mô tả mối liên kết giữa định danh email gốc, tài khoản người dùng, phiên đăng nhập, xác thực OTP, sổ địa chỉ khách hàng, hồ sơ ứng tuyển đối tác, hồ sơ Nhà cung cấp chuyên biệt hóa (`1 — 0..1`), lịch rảnh làm việc và quan hệ khách lưu thợ quen.

```mermaid
%%{init: {"er": {"fontSize": 14, "entityPadding": 14}}}%%
erDiagram
    EMAIL_IDENTITY {
        string email PK
        enum accountType UK
    }

    ACCOUNT {
        long id PK
        string email FK,UK
        enum accountType
        string displayName
        string phone
        enum status
        boolean mustChangePassword
    }

    REFRESH_TOKEN {
        uuid id PK
        long accountId FK
        uuid familyId
        string tokenHash UK
        instant expiresAt
        instant revokedAt
    }

    CUSTOMER_ADDRESS {
        long id PK
        long customerId FK
        string label
        string recipientName
        string recipientPhone
        string addressLine
        string city
        boolean isDefault
    }

    PROVIDER_APPLICATION {
        long id PK
        string email
        string applicantName
        string businessName
        string city
        string documentUrl
        enum status
        long decidedByAdminId FK
    }

    EMAIL_CHALLENGE {
        long id PK
        string email
        enum purpose
        long accountId FK
        long providerApplicationId FK
        instant expiresAt
        int attemptCount
    }

    PROVIDER_PROFILE {
        long accountId PK,FK
        long applicationId FK,UK
        string businessName
        string city
        boolean isVisible
        string bankCode
        enum bankVerificationStatus
        long bankVerifiedByAdminId FK
    }

    PROVIDER_AVAILABILITY {
        long id PK
        long providerId FK
        instant startsAt
        instant endsAt
        enum state
    }

    CUSTOMER_FAVORITE_PROVIDER {
        long id PK
        long customerId FK,UK
        long providerId FK,UK
        instant createdAt
    }

    EMAIL_IDENTITY ||--o| ACCOUNT : "cấp định danh"
    ACCOUNT ||--o{ REFRESH_TOKEN : "sở hữu phiên"
    ACCOUNT ||--o{ CUSTOMER_ADDRESS : "quản lý địa chỉ"
    ACCOUNT |o--o{ PROVIDER_APPLICATION : "Admin xét duyệt"
    ACCOUNT |o--o{ EMAIL_CHALLENGE : "xác thực OTP"
    PROVIDER_APPLICATION |o--o{ EMAIL_CHALLENGE : "xác minh email NCC"
    ACCOUNT ||--o| PROVIDER_PROFILE : "chuyên biệt hóa NCC"
    PROVIDER_APPLICATION ||--o| PROVIDER_PROFILE : "khởi tạo hồ sơ"
    PROVIDER_PROFILE ||--o{ PROVIDER_AVAILABILITY : "thiết lập lịch rảnh"
    PROVIDER_PROFILE ||--o{ CUSTOMER_FAVORITE_PROVIDER : "được khách lưu"
    ACCOUNT ||--o{ CUSTOMER_FAVORITE_PROVIDER : "khách lưu thợ quen"
```

---

## 4. Sơ đồ ERD 2 — Phân hệ Danh mục Dịch vụ, Đặt lịch & Giao dịch Tài chính (11 Thực thể)

Mô tả luồng nghiệp vụ trung tâm: phân cấp danh mục đệ quy (`CATEGORY`), gói dịch vụ (`SERVICE`), ảnh minh họa, khách yêu thích gói dịch vụ, đơn đặt lịch (`BOOKING`), lịch sử chuyển trạng thái (`1 — 1..N`), tài khoản nhận hoàn tiền (`1 — 0..1`), giao dịch thu cọc 30% & thu 70% (`PAYMENT_TRANSACTION`), đối chiếu sự kiện cổng thanh toán (`GATEWAY_EVENT`), hoàn tiền (`REFUND`) và chi trả NCC (`PAYOUT`).

```mermaid
%%{init: {"er": {"fontSize": 14, "entityPadding": 14}}}%%
erDiagram
    CATEGORY {
        long id PK
        long parentId FK
        string name
        string slug UK
        boolean isActive
    }

    SERVICE {
        long id PK
        long providerId FK
        long categoryId FK
        string title
        long basePriceVnd
        int durationMinutes
        enum status
    }

    SERVICE_IMAGE {
        long id PK
        long serviceId FK
        string imageUrl
        int sortOrder
    }

    CUSTOMER_FAVORITE_SERVICE {
        long id PK
        long customerId FK,UK
        long serviceId FK,UK
        instant createdAt
    }

    BOOKING {
        long id PK
        string bookingCode UK
        uuid clientRequestKey
        long customerId FK
        long providerId FK
        long serviceId FK
        long addressId FK
        instant startsAt
        instant endsAt
        enum status
        long totalAmountVnd
        long depositAmountVnd
        long balanceAmountVnd
        enum settlementStatus
        long version
    }

    BOOKING_STATUS_HISTORY {
        long id PK
        long bookingId FK
        enum fromStatus
        enum toStatus
        enum actorType
        long actorAccountId FK
        instant createdAt
    }

    BOOKING_REFUND_ACCOUNT {
        long bookingId PK,FK
        string bankName
        string accountHolderName
        long submittedByCustomerId FK
    }

    PAYOUT {
        long id PK
        long bookingId FK
        long providerId FK
        string merchantTransferReference UK
        long amountVnd
        long settledAmountVnd
        enum status
        long approvedByAdminId FK
    }

    PAYMENT_TRANSACTION {
        long id PK
        long bookingId FK
        enum kind
        string processor
        string merchantReference UK
        long expectedAmountVnd
        long receivedAmountVnd
        enum status
        enum allocationStatus
        long refundDueVnd
    }

    REFUND {
        long id PK
        long paymentTransactionId FK
        string merchantRefundReference UK
        long amountVnd
        long settledAmountVnd
        enum status
        long processedByAdminId FK
    }

    GATEWAY_EVENT {
        long id PK
        string processor UK
        string eventKey UK
        enum eventType
        long paymentTransactionId FK
        long refundId FK
        enum processingStatus
    }

    CATEGORY |o--o{ CATEGORY : "danh mục cha - con"
    CATEGORY ||--o{ SERVICE : "phân loại"
    SERVICE ||--o{ SERVICE_IMAGE : "chứa ảnh"
    SERVICE ||--o{ CUSTOMER_FAVORITE_SERVICE : "được yêu thích"
    SERVICE ||--o{ BOOKING : "áp dụng gói"
    BOOKING ||--|{ BOOKING_STATUS_HISTORY : "ghi lịch sử trạng thái"
    BOOKING ||--o| BOOKING_REFUND_ACCOUNT : "khai báo TK nhận hoàn"
    BOOKING ||--o{ PAYOUT : "chi trả thù lao NCC"
    BOOKING ||--o{ PAYMENT_TRANSACTION : "thu cọc 30% & thu 70%"
    PAYMENT_TRANSACTION ||--o{ REFUND : "phát sinh lệnh hoàn"
    PAYMENT_TRANSACTION |o--o{ GATEWAY_EVENT : "đối chiếu cổng thu"
    REFUND |o--o{ GATEWAY_EVENT : "đối chiếu cổng hoàn"
```

> **Liên kết xuyên phân hệ giữa Sơ đồ ERD 2 và Sơ đồ ERD 1:**
> - `PROVIDER_PROFILE (1) — (0..N) SERVICE` (NCC đăng tải dịch vụ), `PROVIDER_PROFILE (1) — (0..N) BOOKING` (NCC thực hiện đơn), `PROVIDER_PROFILE (1) — (0..N) PAYOUT` (NCC nhận tiền quyết toán).
> - `ACCOUNT (1) — (0..N) BOOKING` (Khách đặt đơn), `ACCOUNT (1) — (0..N) CUSTOMER_FAVORITE_SERVICE` (Khách lưu gói yêu thích), `CUSTOMER_ADDRESS (0..1) — (0..N) BOOKING` (Địa chỉ gốc).

---

## 5. Sơ đồ ERD 3 — Phân hệ Đánh giá, Khiếu nại, Trò chuyện, Thông báo & Quản trị (6 Thực thể chính)

Mô tả các thực thể hậu mãi, hỗ trợ khách hàng, nhắn tin trực tiếp và giám sát hệ thống. Hai thực thể cầu nối `ACCOUNT` (Sơ đồ 1) và `BOOKING` (Sơ đồ 2) được hiển thị rút gọn ở tầng đầu để thể hiện rõ bội số liên kết.

```mermaid
%%{init: {"er": {"fontSize": 14, "entityPadding": 14}}}%%
erDiagram
    ACCOUNT {
        long id PK
        string email UK
        enum accountType
        string displayName
    }

    BOOKING {
        long id PK
        string bookingCode UK
        long customerId FK
        long providerId FK
        enum status
    }

    NOTIFICATION {
        long id PK
        long recipientAccountId FK
        enum type
        string title
        string entityType
        long entityId
        instant readAt
    }

    ADMIN_AUDIT_LOG {
        long id PK
        long adminId FK
        string action
        string entityType
        string entityId
        instant createdAt
    }

    REVIEW {
        long id PK
        long bookingId FK,UK
        int rating
        string comment
        enum status
        long hiddenByAdminId FK
    }

    COMPLAINT {
        long id PK
        long customerId FK
        long bookingId FK
        long assignedAdminId FK
        enum category
        string subject
        enum status
    }

    CONVERSATION {
        long id PK
        enum type
        long customerId FK
        long providerId FK
        long complaintId FK,UK
    }

    MESSAGE {
        long id PK
        long conversationId FK
        long senderId FK
        long bookingId FK
        string body
        string attachmentUrl
        instant readAt
    }

    ACCOUNT ||--o{ NOTIFICATION : "nhận thông báo"
    ACCOUNT ||--o{ ADMIN_AUDIT_LOG : "ghi nhật ký Admin"
    ACCOUNT ||--o{ COMPLAINT : "gửi khiếu nại"
    BOOKING ||--o| REVIEW : "được đánh giá (1 lần)"
    BOOKING |o--o{ COMPLAINT : "gắn với đơn"
    COMPLAINT |o--o| CONVERSATION : "mở kênh chat hỗ trợ"
    CONVERSATION ||--o{ MESSAGE : "chứa chuỗi tin nhắn"
    ACCOUNT ||--o{ MESSAGE : "người gửi"
    BOOKING |o--o{ MESSAGE : "đính kèm ngữ cảnh đơn"
```

---

## 6. Đặc tả Chi tiết Ma trận 32 Mối liên kết & Bội số (Cardinality Matrix)

| STT | Thực thể A | Liên kết | Thực thể B | Bội số (A : B) | Tính chất & Quy tắc nghiệp vụ cốt lõi |
| :---: | :--- | :--- | :--- | :---: | :--- |
| 1 | `EMAIL_IDENTITY` | cấp định danh cho | `ACCOUNT` | `1 : 0..1` | Một email chỉ được đăng ký cho đúng 1 loại vai trò (`CUSTOMER` / `PROVIDER` / `ADMIN`). |
| 2 | `ACCOUNT` | sở hữu phiên | `REFRESH_TOKEN` | `1 : 0..N` | Hỗ trợ đăng nhập đa thiết bị và xoay vòng token (*refresh rotation*) theo `family_id`. |
| 3 | `ACCOUNT` | yêu cầu mã OTP | `EMAIL_CHALLENGE` | `0..1 : 0..N` | Phục vụ đăng ký khách hàng (`REGISTER_CUSTOMER`) và đặt lại mật khẩu (`RESET_PASSWORD`). |
| 4 | `PROVIDER_APPLICATION` | xác minh email qua | `EMAIL_CHALLENGE` | `0..1 : 0..N` | Hồ sơ đăng ký làm NCC phải xác thực OTP (`VERIFY_PROVIDER_APPLICATION`) trước khi chờ Admin duyệt. |
| 5 | `ACCOUNT` *(Admin)* | xét duyệt | `PROVIDER_APPLICATION` | `0..1 : 0..N` | Ghi nhận Admin đã duyệt (`APPROVED`) hoặc từ chối (`REJECTED`) hồ sơ ứng tuyển NCC. |
| 6 | `ACCOUNT` *(Provider)* | chuyên biệt hóa thành | `PROVIDER_PROFILE` | `1 : 0..1` | Quan hệ mở rộng vai trò dùng **Shared Primary Key** (`provider_profiles.account_id = accounts.id`). |
| 7 | `PROVIDER_APPLICATION` | sinh ra | `PROVIDER_PROFILE` | `1 : 0..1` | Ràng buộc `UNIQUE(application_id)`: mỗi hồ sơ được duyệt chỉ sinh ra đúng 1 hồ sơ đối tác. |
| 8 | `ACCOUNT` *(Admin)* | xác minh ngân hàng | `PROVIDER_PROFILE` | `0..1 : 0..N` | Admin kiểm duyệt tài khoản ngân hàng (`VERIFIED`) của NCC trước khi cho phép chi trả `PAYOUT`. |
| 9 | `PROVIDER_PROFILE` | mở / khóa ca | `PROVIDER_AVAILABILITY` | `1 : 0..N` | Quản lý lịch rảnh `AVAILABLE` và lịch bận `BLOCKED` `[starts_at, ends_at)`, tự động gộp các khoảng liền kề. |
| 10 | `ACCOUNT` *(Customer)* | quản lý | `CUSTOMER_ADDRESS` | `1 : 0..N` | Khách lưu nhiều địa chỉ; xóa địa chỉ dùng lưu trữ mềm (`archived_at`) để bảo toàn lịch sử đơn cũ. |
| 11 | `CATEGORY` *(Cha)* | gồm danh mục con | `CATEGORY` *(Con)* | `0..1 : 0..N` | Liên kết tự thân (*Self-Referencing Relationship*) qua `parent_id`, hỗ trợ cây danh mục đa cấp. |
| 12 | `CATEGORY` | phân loại | `SERVICE` | `1 : 0..N` | Mỗi gói dịch vụ bắt buộc thuộc một danh mục đang hoạt động. |
| 13 | `PROVIDER_PROFILE` | cung cấp | `SERVICE` | `1 : 0..N` | Mỗi NCC đăng tải nhiều gói dịch vụ với đơn giá `base_price_vnd` và thời lượng `duration_minutes`. |
| 14 | `SERVICE` | minh họa bởi | `SERVICE_IMAGE` | `1 : 0..N` | Một gói dịch vụ có nhiều ảnh trình chiếu sắp xếp theo `sort_order`. |
| 15 | `ACCOUNT` ↔ `SERVICE` | yêu thích gói *(qua `CUSTOMER_FAVORITE_SERVICE`)* | `SERVICE` | `N : M` | Phân rã thành `ACCOUNT (1—0..N) CUSTOMER_FAVORITE_SERVICE (0..N—1) SERVICE` với `UNIQUE(customer_id, service_id)`. |
| 16 | `ACCOUNT` ↔ `PROVIDER_PROFILE` | lưu thợ quen *(qua `CUSTOMER_FAVORITE_PROVIDER`)* | `PROVIDER_PROFILE` | `N : M` | Phân rã thành `ACCOUNT (1—0..N) CUSTOMER_FAVORITE_PROVIDER (0..N—1) PROVIDER_PROFILE` với `UNIQUE(customer_id, provider_id)`. |
| 17 | `ACCOUNT` *(Customer)* | đặt đơn | `BOOKING` | `1 : 0..N` | Khách tạo yêu cầu đặt lịch kèm `client_request_key` chống tạo trùng đơn. |
| 18 | `PROVIDER_PROFILE` | tiếp nhận & làm | `BOOKING` | `1 : 0..N` | Đơn `CONFIRMED`, `IN_PROGRESS` (hoặc `PENDING_DEPOSIT` còn hạn 15 phút) giữ khung giờ làm việc của NCC. |
| 19 | `SERVICE` | được đặt trong | `BOOKING` | `1 : 0..N` | `BOOKING` chụp *snapshot* tên dịch vụ, thời lượng, tổng tiền và các tỷ lệ chính sách tại thời điểm đặt. |
| 20 | `CUSTOMER_ADDRESS` | tham chiếu địa điểm | `BOOKING` | `0..1 : 0..N` | Tùy chọn (`address_id` có thể `NULL`); địa chỉ thực tế luôn được *snapshot* đầy đủ vào `BOOKING`. |
| 21 | `BOOKING` | lưu vết vòng đời | `BOOKING_STATUS_HISTORY` | `1 : 1..N` | Mọi bước chuyển trạng thái đều ghi ít nhất 1 bản ghi lịch sử bất biến. |
| 22 | `BOOKING` | phát sinh giao dịch thu | `PAYMENT_TRANSACTION` | `1 : 0..N` | Gồm 2 đợt thu `DEPOSIT` (30%) và `BALANCE` (70%), tối đa 1 giao dịch `SUCCEEDED + APPLIED` cho mỗi `kind`. |
| 23 | `PAYMENT_TRANSACTION` | đối chiếu sự kiện cổng | `GATEWAY_EVENT` | `0..1 : 0..N` | Lưu bất biến payload JSON đã xác thực chữ ký HMAC từ VNPay (IPN / Return / QueryDR). |
| 24 | `BOOKING` | khai báo TK nhận hoàn | `BOOKING_REFUND_ACCOUNT` | `1 : 0..1` | Quan hệ `1 — 0..1` dùng **Shared PK** (`booking_id`), lưu thông tin ngân hàng mã hóa AES của khách. |
| 25 | `PAYMENT_TRANSACTION` | được hoàn trả qua | `REFUND` | `1 : 0..N` | Thực thi nghĩa vụ hoàn tiền (`refund_due_vnd`) khi hủy đơn theo chính sách hoặc thanh toán trễ/trùng. |
| 26 | `BOOKING` & `PROVIDER_PROFILE` | được quyết toán qua | `PAYOUT` | `1 : 0..N` | Sau khi chốt đối soát (`FINALIZED`), Admin duyệt chi trả phần thù lao NCC (80% tiền giữ lại sau hoàn). |
| 27 | `BOOKING` | được đánh giá qua | `REVIEW` | `1 : 0..1` | Ràng buộc `UNIQUE(booking_id)`: chỉ đơn `COMPLETED` mới được khách đánh giá 1 lần duy nhất (`1..5` sao). |
| 28 | `ACCOUNT` & `BOOKING` | phát sinh phiếu hỗ trợ | `COMPLAINT` | `1 : 0..N` / `0..1 : 0..N` | Khách gửi khiếu nại về dịch vụ/thanh toán (gắn với `booking_id` cụ thể hoặc hỗ trợ chung `booking_id = NULL`). |
| 29 | `COMPLAINT` | mở kênh trao đổi | `CONVERSATION` | `0..1 : 0..1` | Với `type = 'SUPPORT'`, mỗi khiếu nại liên kết `1 — 0..1` với phòng chat hỗ trợ; với `type = 'PROVIDER'`, nối giữa Khách và NCC. |
| 30 | `CONVERSATION` | chứa tin nhắn | `MESSAGE` | `1 : 0..N` | Lưu nội dung chat, ảnh đính kèm (`attachment_url`), trạng thái đã xem (`read_at`) và mã đơn tùy chọn (`booking_id`). |
| 31 | `ACCOUNT` | nhận thông báo | `NOTIFICATION` | `1 : 0..N` | Thông báo đẩy realtime qua STOMP WebSocket; liên kết đa hình qua cặp `(entity_type, entity_id)`. |
| 32 | `ACCOUNT` *(Admin)* | ghi vết kiểm toán | `ADMIN_AUDIT_LOG` | `1 : 0..N` | Nhật ký bất biến toàn bộ thao tác nhạy cảm của Admin kèm JSON `changes` và `(entity_type, entity_id)`. |
