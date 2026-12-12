# Nestify — Tài Liệu Tích Hợp API (Handoff Frontend & Kiểm Thử)

- **Module:** Thanh toán cọc 30%, phần còn lại 70% & Xử lý kết quả cổng VNPay (`com.homeservice.payment`)
- **Use Case:** UC09 — Thanh toán tiền cọc 30%; UC49 — Xử lý kết quả cổng thanh toán VNPay (`PAY-01` đến `PAY-06`; chi tiết riêng cho UC43 xem thêm [UC43_THANH_TOAN_PHAN_CON_LAI.md](UC43_THANH_TOAN_PHAN_CON_LAI.md))
- **Ngày cập nhật:** 11/12/2026
- **Người phụ trách backend:** Lâm

---

## 1. Phạm vi và trạng thái hiện tại

Tài liệu này mô tả đầy đủ 5 endpoint thanh toán đã triển khai dùng chung cho **tiền cọc 30% (`DEPOSIT` — UC09)**, **phần còn lại 70% (`BALANCE` — UC43)** và **xác minh kết quả từ VNPay (UC49)**:

| Method | Đường dẫn | Đối tượng gọi | Mục đích |
| --- | --- | --- | --- |
| `POST` | `/api/v1/customer/bookings/{bookingId}/payments` | FE Khách hàng (Bearer) | Khởi tạo hoặc lấy lại lượt thanh toán `DEPOSIT` (UC09) hoặc `BALANCE` (UC43) |
| `GET` | `/api/v1/customer/payments/{paymentId}` | FE Khách hàng (Bearer) | Đọc trạng thái giao dịch đã xác minh (chỉ đọc, không gọi VNPay) |
| `POST` | `/api/v1/customer/payments/{paymentId}/sync` | FE Khách hàng (Bearer) | Yêu cầu backend chủ động truy vấn VNPay QueryDR để đồng bộ (UC49) |
| `GET` | `/api/payments/vnpay/return` | Trình duyệt quay về từ VNPay | Redirect `302` về trang kết quả FE; **không đổi trạng thái tiền/đơn** (UC49) |
| `GET` | `/api/payments/vnpay/ipn` | Máy chủ VNPay (Server-to-Server) | Nhận thông báo kết quả thanh toán có chữ ký và chốt tiền/đơn (UC49) |

**Giới hạn phạm vi hiện tại:**
- Đã mở đầy đủ cả `kind = "DEPOSIT"` (UC09) và `kind = "BALANCE"` (UC43 / `PAY-06`, chi tiết quy tắc phần còn lại & gỡ chặn nợ quá hạn MD09 xem [UC43_THANH_TOAN_PHAN_CON_LAI.md](UC43_THANH_TOAN_PHAN_CON_LAI.md)).
- Lịch sử thu/hoàn của khách đã có cả danh sách trên mọi đơn và lịch sử riêng từng đơn: xem [UC45](UC45_LICH_SU_THANH_TOAN_HOAN_TIEN.md). Admin đã có theo dõi/đối soát giao dịch cổng, QueryDR, reprocess và đóng UNKNOWN sau đối soát: xem [UC46](UC46_ADMIN_DOI_SOAT_GIAO_DICH.md).
- Phát lệnh hoàn tiền (UC50), chốt đối soát đơn (UC47) và chi trả NCC (UC48) thuộc phạm vi triển khai sau; các khoản ngoại lệ vẫn được ghi nhận đầy đủ tiền thực thu (`receivedAmountVnd`) và nghĩa vụ hoàn (`refundDueVnd`, `refundReason`).
- Base URL local: `http://localhost:8080`.
- **Quy ước phản hồi:**
  - 3 endpoint `/api/v1/customer/**` thành công trả `StandardResponse<T>` (`success`, `message`, `data`, `timestamp`), lỗi trả `ApiError` (`code`, `message`, `fieldErrors`) hoặc `PaymentApiError` (có thêm `existingPaymentId` cho `409 PAYMENT_IN_PROGRESS`).
  - `GET /api/payments/vnpay/ipn` trả **JSON trần** theo đặc tả VNPay (`{"RspCode":"...","Message":"..."}`), **không** bọc `StandardResponse`.
  - Tất cả 5 endpoint đều đính kèm header `Cache-Control: no-store`.

---

## 2. Xác thực, phân quyền & khôi phục phiên sau redirect

### 2.1. Quyền gọi từng nhóm endpoint
- **3 endpoint `/api/v1/customer/**` được mô tả trong tài liệu này:**
  - Yêu cầu header `Authorization: Bearer <accessJwt>` của tài khoản vai trò `CUSTOMER`.
  - Theo `SecurityConfig`, request gửi kèm Bearer JWT hợp lệ trên `/api/v1/customer/**` **không** bị chặn bởi CSRF (khác với `/api/admin/**` và `/api/auth/**`). FE vẫn giữ `withCredentials: true` theo cấu hình HTTP chung.
  - Ngoài JWT, service đọc lại tài khoản trong DB và yêu cầu đồng thời: `accountType = CUSTOMER`, `status = ACTIVE`, `emailVerifiedAt != null` và đúng chủ đơn (`booking.customer_id == currentAccount.id`). Tài khoản bị khóa hoặc chưa xác thực email sẽ bị từ chối `403 PAYMENT_FORBIDDEN`.
- **2 endpoint `/api/payments/vnpay/ipn` và `/api/payments/vnpay/return`:**
  - Mở công khai **chỉ phương thức `GET`** (`POST` trả `401/403`).
  - Backend tự bỏ qua `Authorization: Bearer` trên 2 route này (tránh lỗi nếu trình duyệt/proxy đính kèm token hết hạn).

### 2.2. Khôi phục đăng nhập trên trang kết quả FE (`/payments/result`)
Khi khách hàng chuyển hướng sang cổng VNPay rồi quay lại `VNPAY_FRONTEND_RESULT_URL` (ví dụ `http://localhost:5173/payments/result`), trang SPA bị tải lại nên `accessJwt` trong RAM biến mất. FE cần làm đúng trình tự:
1. Đợi cơ chế **silent refresh** (`POST /api/auth/refresh` dùng cookie HttpOnly `NESTIFY_REFRESH` + CSRF token) chạy xong (`isInitialized === true`).
2. Sau khi có lại `accessJwt`, gọi `GET /api/v1/customer/payments/{paymentId}` để hiển thị trạng thái đã xác minh.
3. Nếu không có cookie phiên (hết hạn refresh token), điều hướng khách sang `/login` kèm `returnUrl` để quay lại tra cứu giao dịch.
4. **Lưu ý chạy local:** `VNPAY_FRONTEND_RESULT_URL` phải trùng **chính xác hostname và port** nơi FE đã đăng nhập (ví dụ `localhost:5173` khác với `127.0.0.1:5173` vì trình duyệt không chia sẻ cookie giữa 2 host).

---

## 3. Khởi tạo / lấy lại lượt thanh toán cọc — `POST /api/v1/customer/bookings/{bookingId}/payments`

Khởi tạo một lượt thanh toán cọc 30% qua VNPay cho đơn ở trạng thái `PENDING_DEPOSIT` còn hạn (`now < depositDueAt`).

### 3.1. Request

```http
POST /api/v1/customer/bookings/3/payments
Authorization: Bearer <accessJwt-cua-customer>
Content-Type: application/json
```

```json
{
  "kind": "DEPOSIT",
  "clientRequestKey": "af61e68a-933a-4b36-8ef6-6be2cd9b1ac6"
}
```

| Trường | Kiểu | Bắt buộc | Quy tắc |
| --- | --- | --- | --- |
| `kind` | Enum (`DEPOSIT` \| `BALANCE`) | Có | `"DEPOSIT"` cho cọc 30% (UC09, đơn `PENDING_DEPOSIT`); `"BALANCE"` cho 70% còn lại (UC43, đơn `COMPLETED` đã có cọc `APPLIED`, xem [UC43](UC43_THANH_TOAN_PHAN_CON_LAI.md)). |
| `clientRequestKey` | UUID v4 | Có | Khóa chống tạo lặp (idempotency key) do FE sinh cho mỗi lượt thanh toán. |

**Quy tắc bảo mật & dữ liệu server tự tính:**
- Client **không** gửi số tiền, không gửi `returnUrl` hay `ipnUrl`. Backend tự lấy `booking.depositAmountVnd` (đã snapshot lúc tạo đơn) và URL cấu hình trên server.
- Hạn lượt thanh toán `expiresAt = min(createdAt + VNPAY_PAYMENT_TIMEOUT, booking.depositDueAt)` (mặc định `VNPAY_PAYMENT_TIMEOUT = 15m`, cắt tròn về giây chẵn theo múi giờ GMT+7 của VNPay).
- Tạo URL thành công **không bao giờ** chuyển đơn sang `CONFIRMED`; lượt mới luôn bắt đầu ở `status = "PENDING"`.

### 3.2. Quy tắc `clientRequestKey` (Idempotency)
| Tình huống | HTTP | Hành vi của Backend |
| --- | --- | --- |
| Lượt mới hợp lệ | `201 Created` | Tạo `PaymentTransaction` (`PENDING`), ký URL VNPay và trả về `paymentUrl`. |
| Gửi lại **cùng `clientRequestKey` + cùng `kind`** khi lượt cũ còn mở và còn hạn | `200 OK` | Không tạo dòng mới, không kéo dài `expiresAt` hay `depositDueAt`; trả lại đúng lượt cũ kèm `paymentUrl` mới ký theo cùng `merchantReference`, `createdAt`, `expiresAt`. |
| Gửi lại **cùng `clientRequestKey` + cùng `kind`** khi lượt cũ đã kết thúc (`SUCCEEDED`/`FAILED`/`EXPIRED`/`UNKNOWN`) hoặc đã quá hạn | `200 OK` | Trả trạng thái đã xác minh của lượt cũ với `paymentUrl: null`. |
| Gửi lại **cùng `clientRequestKey` nhưng đổi `kind`** | `409 Conflict` | Mã lỗi `IDEMPOTENCY_KEY_CONFLICT`. |
| Gửi **`clientRequestKey` mới** trong khi đơn đang có lượt `CREATED` / `PENDING` / `UNKNOWN` | `409 Conflict` | Mã lỗi `PAYMENT_IN_PROGRESS` kèm `existingPaymentId` để FE điều hướng theo dõi/đồng bộ lượt đang mở. |
| Gửi **`clientRequestKey` mới** sau khi lượt cũ đã kết luận `FAILED` hoặc `EXPIRED` và đơn vẫn còn `PENDING_DEPOSIT` chưa hết hạn | `201 Created` | Cho phép tạo lượt thanh toán mới để khách thử lại bằng thẻ khác. |

### 3.3. Response thành công — `201 Created` (lượt mới) / `200 OK` (gửi lại cùng khóa)

```json
{
  "success": true,
  "message": "Khởi tạo lượt thanh toán thành công",
  "data": {
    "id": 3,
    "bookingId": 3,
    "bookingStatus": "PENDING_DEPOSIT",
    "kind": "DEPOSIT",
    "processor": "VNPAY",
    "environment": "sandbox",
    "merchantReference": "NP20261206152215B3R63E132CF",
    "clientRequestKey": "af61e68a-933a-4b36-8ef6-6be2cd9b1ac6",
    "expectedAmountVnd": 75000,
    "receivedAmountVnd": null,
    "status": "PENDING",
    "allocationStatus": null,
    "refundDueVnd": null,
    "refundReason": null,
    "paymentUrl": "https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html?vnp_Amount=7500000&...",
    "expiresAt": "2026-12-06T08:37:03Z",
    "gatewayPaidAt": null,
    "succeededAt": null,
    "failureReason": null,
    "createdAt": "2026-12-06T08:22:15Z",
    "updatedAt": "2026-12-06T08:22:15Z"
  },
  "timestamp": "2026-12-06T08:22:15.120Z"
}
```

*(Khi gửi lại cùng khóa `200 OK`, `message` là `"Trả lại lượt thanh toán đã khởi tạo"`.)*

| Trường trong `data` | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `id` | `number` | ID giao dịch nội bộ (`paymentId`). |
| `bookingId` | `number` | ID đơn đặt lịch. |
| `bookingStatus` | `BookingStatus` | Trạng thái hiện tại của đơn (`PENDING_DEPOSIT`, `CONFIRMED`, `EXPIRED`...). |
| `kind` | `PaymentKind` | Loại khoản thu (`DEPOSIT` hoặc `BALANCE`). |
| `processor` | `string` | Tên cổng thanh toán (`"VNPAY"`). |
| `environment` | `string` | Môi trường cổng (`"sandbox"` hoặc `"live"`). FE hiển thị nhãn rõ khi là `sandbox`. |
| `merchantReference` | `string` | Mã tham chiếu duy nhất gửi sang VNPay (`vnp_TxnRef`). |
| `clientRequestKey` | `UUID` | Khóa idempotency của lượt thanh toán *(chỉ trả ở `POST`, không trả ở `GET`/`sync`)*. |
| `expectedAmountVnd` | `number` | Số tiền yêu cầu thu (VND nguyên, chụp từ đơn). |
| `receivedAmountVnd` | `number \| null` | Số tiền thực thu do VNPay xác minh; luôn `null` cho tới khi `status = SUCCEEDED`. |
| `status` | `PaymentStatus` | `CREATED`, `PENDING`, `UNKNOWN`, `SUCCEEDED`, `FAILED`, `EXPIRED`. |
| `allocationStatus` | `PaymentAllocationStatus \| null` | `APPLIED`, `RETURN_REQUIRED`, `UNRESOLVED`; luôn `null` khi `status != SUCCEEDED`. |
| `refundDueVnd` | `number \| null` | Nghĩa vụ hoàn tiền (VND) gắn với lượt này nếu có. |
| `refundReason` | `RefundReason \| null` | Lý do phát sinh nghĩa vụ hoàn (`CANCEL_POLICY`, `DUPLICATE`, `AMOUNT_MISMATCH`, `LATE_AFTER_EXPIRY`, `INVALID_PHASE`). |
| `paymentUrl` | `string \| null` | URL VNPay đã ký để FE chuyển hướng (`window.location.assign(paymentUrl)`). Trả `null` nếu lượt không còn thanh toán được. |
| `expiresAt` | `Instant (ISO-8601 UTC)` | Hạn của lượt thanh toán trên VNPay. |
| `gatewayPaidAt` | `Instant \| null` | Thời điểm cổng VNPay ghi nhận thu tiền (`vnp_PayDate`). |
| `succeededAt` | `Instant \| null` | Thời điểm backend xác minh thành công và ghi sổ. |
| `failureReason` | `string \| null` | Thông báo công khai đã lọc cho khách khi thất bại / hết hạn / `UNKNOWN`; có thể kèm `(rc=..., ts=...)`. Không trả nguyên văn ghi chú đối soát của admin. |
| `createdAt`, `updatedAt` | `Instant` | Thời điểm tạo và cập nhật bản ghi. |

---

## 4. Đọc trạng thái giao dịch đã xác minh — `GET /api/v1/customer/payments/{paymentId}`

Endpoint **chỉ đọc** cho chủ đơn tra cứu trạng thái thực tế trong DB.
- **Không** gọi ra cổng VNPay, **không** tạo lượt thu mới, **không** tự đổi lượt quá `expiresAt` sang `FAILED`/`EXPIRED` (vì quá hạn trên trình duyệt không đồng nghĩa khách chưa bị trừ tiền tại ngân hàng).
- Không trả `paymentUrl`, `clientRequestKey`, payload thô hay chữ ký VNPay.
- An toàn cho FE gọi ngay khi vào trang `/payments/result` và polling nhẹ định kỳ (ví dụ 2–3 giây/lần trong tối đa 15–30 giây) để chờ IPN về.

```http
GET /api/v1/customer/payments/3
Authorization: Bearer <accessJwt-cua-customer>
```

### Ví dụ 1 — Đã xác minh thành công & chốt đơn (`200 OK`)

```json
{
  "success": true,
  "message": "Lấy thông tin giao dịch thanh toán thành công",
  "data": {
    "id": 3,
    "bookingId": 3,
    "bookingStatus": "CONFIRMED",
    "kind": "DEPOSIT",
    "processor": "VNPAY",
    "environment": "sandbox",
    "merchantReference": "NP20261206152215B3R63E132CF",
    "expectedAmountVnd": 75000,
    "receivedAmountVnd": 75000,
    "status": "SUCCEEDED",
    "allocationStatus": "APPLIED",
    "refundDueVnd": 0,
    "refundReason": null,
    "expiresAt": "2026-12-06T08:37:03Z",
    "gatewayPaidAt": "2026-12-06T08:22:54Z",
    "succeededAt": "2026-12-06T08:23:00Z",
    "failureReason": null,
    "createdAt": "2026-12-06T08:22:15Z",
    "updatedAt": "2026-12-06T08:23:00Z"
  },
  "timestamp": "2026-12-06T08:23:05.000Z"
}
```

### Ví dụ 2 — Thanh toán thất bại do lỗi thẻ (`200 OK`, cho phép thử lại)

```json
{
  "success": true,
  "message": "Lấy thông tin giao dịch thanh toán thành công",
  "data": {
    "id": 4,
    "bookingId": 4,
    "bookingStatus": "PENDING_DEPOSIT",
    "kind": "DEPOSIT",
    "processor": "VNPAY",
    "environment": "sandbox",
    "merchantReference": "NP20261206153000B4R91A2B3C4",
    "expectedAmountVnd": 75000,
    "receivedAmountVnd": null,
    "status": "FAILED",
    "allocationStatus": null,
    "refundDueVnd": null,
    "refundReason": null,
    "expiresAt": "2026-12-06T08:45:00Z",
    "gatewayPaidAt": null,
    "succeededAt": null,
    "failureReason": "Tài khoản không đủ số dư để thực hiện giao dịch (rc=51, ts=02).",
    "createdAt": "2026-12-06T08:30:00Z",
    "updatedAt": "2026-12-06T08:30:40Z"
  },
  "timestamp": "2026-12-06T08:30:42.000Z"
}
```

### Ví dụ 3 — Tiền về muộn sau khi đơn hết hạn giữ chỗ (`200 OK`, ghi nhận nghĩa vụ hoàn đủ)

```json
{
  "success": true,
  "message": "Lấy thông tin giao dịch thanh toán thành công",
  "data": {
    "id": 5,
    "bookingId": 5,
    "bookingStatus": "EXPIRED",
    "kind": "DEPOSIT",
    "processor": "VNPAY",
    "environment": "sandbox",
    "merchantReference": "NP20261206150000B5R11AA22BB",
    "expectedAmountVnd": 75000,
    "receivedAmountVnd": 75000,
    "status": "SUCCEEDED",
    "allocationStatus": "RETURN_REQUIRED",
    "refundDueVnd": 75000,
    "refundReason": "LATE_AFTER_EXPIRY",
    "expiresAt": "2026-12-06T08:15:00Z",
    "gatewayPaidAt": "2026-12-06T08:16:10Z",
    "succeededAt": "2026-12-06T08:16:12Z",
    "failureReason": null,
    "createdAt": "2026-12-06T08:00:00Z",
    "updatedAt": "2026-12-06T08:16:12Z"
  },
  "timestamp": "2026-12-06T08:16:15.000Z"
}
```

---

## 5. Đồng bộ trạng thái chủ động qua VNPay QueryDR — `POST /api/v1/customer/payments/{paymentId}/sync`

Dùng khi giao dịch đang ở `CREATED` / `PENDING` / `UNKNOWN` / `FAILED` / `EXPIRED` và khách bấm **"Đồng bộ trạng thái"** (hoặc khi IPN bị trễ/mất mạng). **Không** tạo lượt thanh toán mới.

```http
POST /api/v1/customer/payments/3/sync
Authorization: Bearer <accessJwt-cua-customer>
```

*(Để trống body.)*

**Hành vi quan trọng:**
1. Nếu giao dịch trong DB đã là `SUCCEEDED`, backend trả ngay `200 OK` (cấu trúc giống `GET /api/v1/customer/payments/{paymentId}`) mà không gọi lại VNPay và không tiêu hao rate-limit.
2. Áp dụng giới hạn tần suất theo từng `paymentId` dựa trên `VNPAY_SYNC_MIN_INTERVAL` (mặc định **`10s`**). Gọi liên tiếp trong khoảng chờ trả **`429 PAYMENT_SYNC_TOO_SOON`** kèm header **`Retry-After: <số_giây>`**.
3. Backend gọi API VNPay QueryDR (`vnp_Command=querydr`) hoàn toàn **ngoài mọi transaction/khóa DB**, xác thực chữ ký phản hồi, phân biệt rõ `vnp_ResponseCode = "00"` (API truy vấn thành công) với `vnp_TransactionStatus = "00"` (giao dịch thực sự đã thu tiền), rồi áp dụng bằng chung bộ đối soát với IPN.
4. Khi QueryDR trả `vnp_ResponseCode = "91"` (không tìm thấy giao dịch trên VNPay):
   - Trước mốc `expiresAt + VNPAY_NOT_FOUND_EXPIRE_GRACE` (mặc định `60s`): giữ nguyên `PENDING` (tránh đánh hết hạn nhầm khi khách đang ở trang nhập thẻ).
   - Từ mốc `expiresAt + grace` trở đi: kết luận `EXPIRED` (không bao giờ hạ `UNKNOWN`).
5. Nếu cổng VNPay timeout, lỗi mạng hoặc trả phản hồi thiếu/sai chữ ký (ví dụ VNPay Sandbox QueryDR trả lỗi `99` không ký): trả **`503 PAYMENT_GATEWAY_UNAVAILABLE`** và **giữ nguyên trạng thái giao dịch hiện có** (tuyệt đối không giả lập `FAILED`/`SUCCEEDED`).

**Response `200 OK`:** giống hệt cấu trúc `StandardResponse<PaymentDetailResponse>` của mục 4, với `message = "Đồng bộ trạng thái giao dịch thanh toán thành công"`.

---

## 6. Trình duyệt quay về từ VNPay — `GET /api/payments/vnpay/return`

URL này được cấu hình vào `VNPAY_RETURN_URL` để VNPay chuyển hướng trình duyệt của khách sau khi thao tác xong trên cổng thanh toán. **FE không gọi trực tiếp API này bằng XHR/fetch.**

- **Phản hồi:** `302 Found` kèm `Cache-Control: no-store` và header `Location`:
  ```text
  <VNPAY_FRONTEND_RESULT_URL>?paymentId=3&merchantReference=NP20261206152215B3R63E132CF&returnStatus=pending_verification
  ```
- **Bảo mật:** Backend xác thực chữ ký `vnp_SecureHash` và `vnp_TmnCode` trước khi tra `paymentId`. Nếu thiếu/sai chữ ký, sai `vnp_TmnCode`, hoặc cổng đang tắt (`PAYMENT_ENABLED=false`), backend **không trả `paymentId`** và ép `returnStatus=unverified`.
- **Chỉ đọc:** Endpoint này **không bao giờ** cập nhật `PaymentTransaction` hay `Booking`.

| Giá trị `returnStatus` | Ý nghĩa gợi ý (KHÔNG dùng để chốt tiền) |
| --- | --- |
| `pending_verification` | Chữ ký Return URL hợp lệ và `vnp_ResponseCode = 00` (hoặc trống); trình duyệt quay về và chờ trạng thái chính thức từ `GET /api/v1/customer/payments/{paymentId}`. |
| `cancelled` | Chữ ký Return URL hợp lệ và `vnp_ResponseCode = 24` (khách bấm hủy trên VNPay); vẫn chờ xác minh chính thức qua IPN/QueryDR. |
| `expired` | Chữ ký Return URL hợp lệ và `vnp_ResponseCode = 11` (hết hạn phiên trên VNPay); vẫn chờ xác minh chính thức qua IPN/QueryDR. |
| `unverified` | Return URL thiếu/sai chữ ký, sai merchant, cổng tắt hoặc mã lỗi khác; FE bỏ qua gợi ý URL và chỉ tin kết quả từ API có xác thực. |

---

## 7. Webhook IPN từ VNPay — `GET /api/payments/vnpay/ipn`

Endpoint server-to-server do **máy chủ VNPay** gọi tới URL HTTPS công khai đã đăng ký (`VNPAY_IPN_URL`). **FE không gọi endpoint này.**

- **Xác thực:** Kiểm tra chữ ký HMAC-SHA512 (`vnp_SecureHash`, so sánh constant-time), `vnp_TmnCode`, đơn vị tiền `vnp_Amount` (`VND × 100`), thời gian `vnp_PayDate` (`yyyyMMddHHmmss`, GMT+7).
- **Nguyên tử & chỉ ACK sau commit:** Lưu `GatewayEvent` (bằng chứng đã lọc bỏ chữ ký/bí mật), cập nhật `PaymentTransaction`, xác nhận `Booking` + ghi `BookingStatusHistory` trong **cùng một DB transaction**. Nếu lỗi DB xảy ra, toàn bộ rollback và trả `RspCode = "99"` để VNPay gọi lại.

### Bảng mã ACK trả cho VNPay (`HTTP 200 OK`, JSON trần)

| JSON phản hồi | Khi nào trả |
| --- | --- |
| `{"RspCode":"00","Message":"Confirm Success"}` | Áp dụng kết quả hợp lệ lần đầu (kể cả kết quả `FAILED`, `EXPIRED`, `UNKNOWN`, `DUPLICATE`, `LATE_AFTER_EXPIRY` đã ghi nhận xong vào DB). |
| `{"RspCode":"01","Message":"Order not Found"}` | Chữ ký hợp lệ nhưng không tìm thấy `vnp_TxnRef`; sự kiện vẫn được lưu `NEEDS_REVIEW` để không mất bằng chứng. |
| `{"RspCode":"02","Message":"Order already confirmed"}` | Sự kiện đã được xử lý (`APPLIED`) trước đó, hoặc giao dịch đã ở trạng thái `SUCCEEDED` nhất quán (chống lặp / bỏ qua thông báo cũ). |
| `{"RspCode":"04","Message":"Invalid amount"}` | Số tiền trên IPN không khớp `expectedAmountVnd` (nếu `SUCCEEDED` vẫn ghi thực thu + `RETURN_REQUIRED` + `AMOUNT_MISMATCH` và không xác nhận đơn; nếu thất bại thì chuyển lượt mở sang `UNKNOWN` + `NEEDS_REVIEW`). |
| `{"RspCode":"97","Message":"Invalid Checksum"}` | Sai chữ ký `vnp_SecureHash` hoặc sai `vnp_TmnCode` (không lưu sự kiện). |
| `{"RspCode":"99","Message":"Unknown error"}` | Thiếu tham số / payload sai định dạng, cổng đang tắt, mâu thuẫn `externalTransactionId`/tiền trên giao dịch đã `SUCCEEDED`, hoặc lỗi DB đã rollback. |

### Bảng xử lý tình huống tiền ngoại lệ & lỗi thẻ (tự động ở Backend)

| Tình huống IPN / QueryDR | `status` | `allocationStatus` | `refundDueVnd` / `refundReason` | `bookingStatus` |
| --- | --- | --- | --- | --- |
| Cọc đúng tiền, đơn `PENDING_DEPOSIT` còn hạn | `SUCCEEDED` | `APPLIED` | `0` / `null` | Chuyển `CONFIRMED` |
| Thu trùng (đơn đã có cọc `APPLIED` hoặc đã `CONFIRMED`) | `SUCCEEDED` | `RETURN_REQUIRED` | Bằng `receivedAmountVnd` / `DUPLICATE` | Giữ nguyên |
| Sai số tiền (`received != expected`) | `SUCCEEDED` | `RETURN_REQUIRED` | Bằng `receivedAmountVnd` / `AMOUNT_MISMATCH` | Không xác nhận đơn |
| Tiền về muộn sau `EXPIRED` hoặc đúng/sau `depositDueAt` | `SUCCEEDED` | `RETURN_REQUIRED` | Bằng `receivedAmountVnd` / `LATE_AFTER_EXPIRY` | `EXPIRED` (không hồi sinh) |
| Tiền về sau khi đơn đã `CANCELLED` (có snapshot `refundPercent`) | `SUCCEEDED` | `APPLIED` | `roundHalfUp(received × refundPercent / 100)` / `CANCEL_POLICY` (nếu `> 0`) | Giữ `CANCELLED` |
| Tiền về sau `CANCELLED` nhưng thiếu snapshot tỷ lệ hoàn | `SUCCEEDED` | `UNRESOLVED` | `null` / `null` (`GatewayEvent = NEEDS_REVIEW`) | Giữ `CANCELLED` |
| Thẻ không đủ số dư (`51`), bị khóa (`12`), sai OTP (`13`), khách hủy (`24`), chưa ĐK InternetBanking (`09`), sai xác thực >3 lần (`10`), vượt hạn mức (`65`), NH bảo trì (`75`), sai MK thanh toán (`79`), từ chối/thẻ hết hạn (`ts=02`) | `FAILED` | `null` | `null` / `null` (`failureReason` tiếng Việt chi tiết) | Giữ `PENDING_DEPOSIT` (hoặc `EXPIRED` nếu đã quá hạn) |
| Hết hạn chờ thanh toán (`rc=11`) | `EXPIRED` | `null` | `null` / `null` | Giữ `PENDING_DEPOSIT` (hoặc `EXPIRED` nếu đã quá hạn) |
| Nghi ngờ gian lận (`rc=07`), giao dịch đảo/hoàn (`ts=04/05/06/07/09`) hoặc mâu thuẫn bằng chứng | `UNKNOWN` | `null` | `null` / `null` (`GatewayEvent = NEEDS_REVIEW`) | Giữ nguyên; **chặn tạo lượt mới** |

---

## 8. Bảng Enum & quy tắc hiển thị trên Frontend

### 8.1. Trạng thái giao dịch (`PaymentStatus`) và cách render
| `status` | `allocationStatus` | FE nên hiển thị gì | Cho phép bấm "Thử thanh toán lại"? |
| --- | --- | --- | --- |
| `CREATED` / `PENDING` | `null` | Banner **"Đang chờ xác minh từ VNPay"**; không hiện đã thu tiền (`receivedAmountVnd` là `null`). Cho polling `GET` nhẹ và hiện nút **"Đồng bộ trạng thái"**. | **Không** (tránh thu trùng). |
| `SUCCEEDED` | `APPLIED` | Banner xanh **"Thanh toán cọc thành công"**, hiện `receivedAmountVnd` và trạng thái đơn `bookingStatus` (`CONFIRMED`). | **Không**. |
| `SUCCEEDED` | `RETURN_REQUIRED` | Banner cảnh báo **"Đã ghi nhận thực thu nhưng phát sinh nghĩa vụ hoàn tiền"**, hiện `receivedAmountVnd`, `refundDueVnd` và `refundReason`. Không hiển thị như đơn đã xác nhận thành công. | Tùy trạng thái đơn (thường đơn đã `EXPIRED` hoặc đã có khoản `APPLIED` khác). |
| `SUCCEEDED` | `UNRESOLVED` | Banner cảnh báo **"Đã ghi nhận tiền thực thu, đang chờ đối soát hoàn tiền"**. | **Không**. |
| `UNKNOWN` | `null` | Banner cam **"Giao dịch đang chờ đối soát (UNKNOWN)"**, giải thích tạm khóa tạo lượt mới để tránh trừ tiền hai lần; giữ nút **"Đồng bộ trạng thái"**. | **Không**. |
| `FAILED` / `EXPIRED` | `null` | Banner đỏ kèm nguyên văn `payment.failureReason` từ backend. | **Có** nếu `bookingStatus === "PENDING_DEPOSIT"` (tạo `clientRequestKey` UUID mới). Nếu `bookingStatus === "EXPIRED"` thì ẩn nút và báo đơn đã hết hạn. |

### 8.2. Diễn giải `RefundReason` cho UI
- `CANCEL_POLICY`: Hoàn theo chính sách hủy đơn.
- `DUPLICATE`: Thu trùng nhiều lượt cọc — cần hoàn đủ.
- `AMOUNT_MISMATCH`: Số tiền thực thu không khớp số tiền yêu cầu — cần hoàn đủ.
- `LATE_AFTER_EXPIRY`: Tiền về sau khi đơn đã hết hạn giữ chỗ — cần hoàn đủ.
- `INVALID_PHASE`: Tiền về ở giai đoạn đơn không hợp lệ — cần hoàn đủ.

### 8.3. Lưu ý phối hợp cho phần tra cứu đơn & báo cáo (Cường)
- Không suy diễn "đã trả cọc" hay "đã hoàn tiền" chỉ từ `BookingStatus`.
- Cọc hợp lệ của đơn luôn đọc từ `payment_transactions` có `kind = DEPOSIT`, `status = SUCCEEDED`, `allocation_status = APPLIED`.
- Khi còn lượt mở (`CREATED`/`PENDING`/`UNKNOWN`) hoặc giao dịch `SUCCEEDED` nhưng `allocation_status = UNRESOLVED` / `refund_due_vnd IS NULL`, các trường tổng nghĩa vụ hoàn (`refundDueVnd` / `estimatedRefundAmountVnd`) sẽ là `null` (chưa kết luận), không ép về `0`.

---

## 9. Bảng mã lỗi tổng hợp (`ApiError` / `PaymentApiError`)

Mọi lỗi trên 3 endpoint `/api/v1/customer/**` trả cấu trúc `ApiError`:

```json
{
  "code": "BOOKING_NOT_PAYABLE",
  "message": "Đơn đặt lịch không ở trạng thái chờ thanh toán cọc (PENDING_DEPOSIT). Trạng thái hiện tại: PENDING_PROVIDER_CONFIRMATION",
  "fieldErrors": {}
}
```

Riêng **`409 PAYMENT_IN_PROGRESS`** trả `PaymentApiError` có thêm `existingPaymentId`:

```json
{
  "code": "PAYMENT_IN_PROGRESS",
  "message": "Đơn đặt lịch đang có lượt thanh toán chờ xác minh. Vui lòng theo dõi hoặc đồng bộ lượt thanh toán hiện tại.",
  "fieldErrors": {},
  "existingPaymentId": 3
}
```

| HTTP | `code` | Endpoint | Ý nghĩa & cách FE xử lý |
| --- | --- | --- | --- |
| `400` | `VALIDATION_ERROR` | `POST .../payments` | Thiếu `kind` hoặc `clientRequestKey` (chi tiết trong `fieldErrors`). |
| `400` | `BAD_REQUEST` | Tất cả | JSON sai định dạng / `clientRequestKey` không phải UUID / `paymentId` không phải số. |
| `401` | `AUTHENTICATION_REQUIRED` | `/api/v1/customer/**` | Chưa đăng nhập hoặc `accessJwt` hết hạn → chạy refresh token rồi thử lại. |
| `403` | `ACCESS_DENIED` / `PAYMENT_FORBIDDEN` | `/api/v1/customer/**` | Sai vai trò (không phải `CUSTOMER`), không phải chủ đơn, hoặc tài khoản bị khóa / chưa xác thực email. |
| `404` | `NOT_FOUND` / `PAYMENT_NOT_FOUND` | `/api/v1/customer/**` | Không tìm thấy `bookingId` hoặc `paymentId`. |
| `409` | `BOOKING_NOT_PAYABLE` | `POST .../payments` | Đơn không ở đúng trạng thái (`PENDING_DEPOSIT` cho `DEPOSIT`, `COMPLETED` + đã có cọc `APPLIED` cho `BALANCE`), khoản đó đã trả `APPLIED`, hoặc cọc còn dưới 1 giây giữ chỗ. |
| `409` | `BOOKING_EXPIRED` | `POST .../payments` | Đơn đã quá hạn giữ chỗ (`EXPIRED`, backend đã chốt hết hạn trong DB) → FE tải lại chi tiết đơn. |
| `409` | `IDEMPOTENCY_KEY_CONFLICT` | `POST .../payments` | Dùng lại `clientRequestKey` cũ cho một `kind` khác trên cùng đơn. |
| `409` | `PAYMENT_IN_PROGRESS` | `POST .../payments` | Đang có lượt `CREATED`/`PENDING`/`UNKNOWN` → FE dùng `existingPaymentId` để gọi `GET /api/v1/customer/payments/{existingPaymentId}` hoặc điều hướng sang trang kết quả/đồng bộ. |
| `429` | `PAYMENT_SYNC_TOO_SOON` | `POST .../sync` | Bấm đồng bộ quá nhanh → đọc header `Retry-After` (giây) để đếm ngược vô hiệu hóa nút Sync. |
| `503` | `PAYMENT_GATEWAY_DISABLED` | `POST .../payments`, `POST .../sync` | Cổng VNPay đang tắt (`PAYMENT_ENABLED=false`) → thông báo bảo trì; `GET /payments/{id}` vẫn hoạt động bình thường (`200 OK`). |
| `503` | `PAYMENT_GATEWAY_UNAVAILABLE` | `POST .../sync` | Không kết nối được VNPay, timeout, hoặc VNPay trả phản hồi QueryDR không có/sai chữ ký → giữ nguyên trạng thái giao dịch và cho thử lại sau. |

---

## 10. Hướng dẫn tích hợp FE & kiểm thử Sandbox

### 10.1. Luồng chuẩn cho FE khách hàng (TLam)
1. **Trang chi tiết đơn (`/customer/bookings/:id`):**
   - Chỉ hiển thị khung **Thanh toán cọc 30% qua VNPay** khi `booking.status === "PENDING_DEPOSIT"`.
   - Sinh sẵn 1 `clientRequestKey` (UUID v4) lưu tạm trong state/sessionStorage theo `bookingId` để chống bấm đúp nút.
   - Khi bấm **Thanh toán cọc**: gọi `POST /api/v1/customer/bookings/{bookingId}/payments` với `{ kind: "DEPOSIT", clientRequestKey }`.
   - Nhận `201`/`200` có `data.paymentUrl` → lưu `data.id` (nếu cần) rồi chuyển hướng `window.location.assign(data.paymentUrl)`.
   - Nếu gặp `409 PAYMENT_IN_PROGRESS` → điều hướng sang `/payments/result?paymentId=<existingPaymentId>`.
2. **Trang kết quả thanh toán (`/payments/result`):**
   - Đọc `paymentId` từ query string *(chỉ dùng để gọi API, không tin `returnStatus` để chốt tiền)*.
   - Đợi silent refresh xong → gọi `GET /api/v1/customer/payments/{paymentId}`.
   - Nếu `status === "PENDING"`: có thể tự gọi lại `GET` mỗi 2–3 giây (tối đa vài lần) trong lúc chờ IPN, kèm nút **"Đồng bộ trạng thái"** gọi `POST /api/v1/customer/payments/{paymentId}/sync` (tôn trọng `429` + `Retry-After`).
   - Nếu `status === "FAILED"` hoặc `"EXPIRED"` và `bookingStatus === "PENDING_DEPOSIT"`: hiển thị `failureReason` + nút **"Thử thanh toán lại"** (sinh `clientRequestKey` UUID mới).

### 10.2. Cấu hình môi trường backend (placeholder)
Xem đầy đủ trong [backend/.env.example](../backend/.env.example) và [backend-config.md](../docs/backend-config.md):

```properties
PAYMENT_ENABLED=true
VNPAY_ENVIRONMENT=sandbox
VNPAY_TMN_CODE=YOUR_VNPAY_TMN_CODE
VNPAY_HASH_SECRET=YOUR_VNPAY_HASH_SECRET_MIN_16_CHARS
VNPAY_PAY_URL=https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html
VNPAY_QUERY_URL=https://sandbox.vnpaytest.vn/merchant_webapi/api/transaction
VNPAY_RETURN_URL=http://localhost:8080/api/payments/vnpay/return
VNPAY_IPN_URL=https://your-public-domain.example.com/api/payments/vnpay/ipn
VNPAY_FRONTEND_RESULT_URL=http://localhost:5173/payments/result
```

*(Không bao giờ commit `VNPAY_TMN_CODE` hoặc `VNPAY_HASH_SECRET` thật vào git. Khi chạy local muốn nhận IPN thật từ VNPay Sandbox, dùng HTTPS tunnel như Cloudflare Tunnel trỏ về `http://127.0.0.1:8080` và khai báo `https://<domain>/api/payments/vnpay/ipn` trên Merchant VNPay Sandbox.)*

### 10.3. Bộ thẻ test NCB trên VNPay Sandbox
*(Ngân hàng `NCB`, tên chủ thẻ `NGUYEN VAN A`, ngày phát hành `07/15`, OTP `123456`)*:

| Kịch bản test | Số thẻ | Kết quả kỳ vọng sau IPN |
| --- | --- | --- |
| Thanh toán thành công | `9704198526191432198` | `status = SUCCEEDED`, `allocationStatus = APPLIED`, `bookingStatus = CONFIRMED` |
| Không đủ số dư | `9704195798459170488` | `status = FAILED`, `failureReason` tiếng Việt (`rc=51`), đơn vẫn `PENDING_DEPOSIT` cho thử lại |
| Thẻ bị khóa | `9704193370791314` | `status = FAILED`, `failureReason` tiếng Việt (`rc=12`), đơn vẫn `PENDING_DEPOSIT` cho thử lại |
| Thẻ hết hạn | `9704194841945513` | Bị từ chối trên cổng VNPay hoặc `status = FAILED`, đơn vẫn `PENDING_DEPOSIT` cho thử lại |
| Khách tự bấm Hủy trên VNPay | — | `status = FAILED`, `failureReason` tiếng Việt (`rc=24`), đơn vẫn `PENDING_DEPOSIT` cho thử lại |
