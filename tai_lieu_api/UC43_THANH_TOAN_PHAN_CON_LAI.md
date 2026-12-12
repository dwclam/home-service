# Nestify — Tài Liệu Tích Hợp API (Handoff Frontend & Kiểm Thử)

- **Module:** Thanh toán phần còn lại 70% (`com.homeservice.payment`)
- **Use Case:** UC43 — Khách hàng thanh toán phần còn lại 70% sau khi hoàn thành dịch vụ (`PAY-06`)
- **Ngày cập nhật:** 11/12/2026
- **Người phụ trách backend:** Lâm
- **Tài liệu dùng chung nền tảng VNPay (IPN, Return URL, QueryDR `/sync`, cấu hình sandbox, thẻ test):** xem [UC09_49_THANH_TOAN_COC_VNPAY.md](UC09_49_THANH_TOAN_COC_VNPAY.md).
- **Lịch sử thu/hoàn và đối soát sau thanh toán:** [UC45 — lịch sử của khách](UC45_LICH_SU_THANH_TOAN_HOAN_TIEN.md), [UC46 — đối soát giao dịch của admin](UC46_ADMIN_DOI_SOAT_GIAO_DICH.md).

---

## 1. Phạm vi và nguyên tắc dùng chung

UC43 **không tạo controller hay cổng thanh toán riêng** — sử dụng lại nguyên 5 endpoint của hệ thống thanh toán VNPay với **`kind = "BALANCE"`**:

| Method | Đường dẫn | Mục đích trong UC43 |
| --- | --- | --- |
| `POST` | `/api/v1/customer/bookings/{bookingId}/payments` | Khởi tạo hoặc lấy lại lượt thanh toán 70% (`kind = "BALANCE"`) |
| `GET` | `/api/v1/customer/payments/{paymentId}` | Đọc trạng thái giao dịch 70% đã xác minh (chỉ đọc, không gọi VNPay) |
| `POST` | `/api/v1/customer/payments/{paymentId}/sync` | Đồng bộ chủ động qua VNPay QueryDR cho lượt 70% |
| `GET` | `/api/payments/vnpay/return` | Redirect `302` về `VNPAY_FRONTEND_RESULT_URL` (không tự chốt tiền) |
| `GET` | `/api/payments/vnpay/ipn` | Webhook VNPay xác minh chữ ký và ghi nhận thu 70% |

**Điểm khác biệt cốt lõi giữa `BALANCE` (UC43) và `DEPOSIT` (UC09):**
1. **Điều kiện đơn hợp lệ:** đơn phải đang ở trạng thái **`COMPLETED`** (NCC đã hoàn thành ở UC22) **VÀ** đã có khoản cọc hợp lệ (`DEPOSIT + SUCCEEDED + APPLIED`) trong DB.
2. **Số tiền:** backend luôn lấy từ snapshot **`booking.balanceAmountVnd`** (> 0), tuyệt đối bỏ qua số tiền client gửi lên.
3. **Vẫn cho thanh toán khi đã quá hạn `balanceDueAt` (24h sau hoàn thành):**
   - Khác với cọc (`DEPOSIT` quá `depositDueAt` sẽ hết hạn đơn sang `EXPIRED`), đơn `COMPLETED` quá `balanceDueAt` **không bị hết hạn** — khách **vẫn được thanh toán 70%** để trả nợ và **gỡ chặn đặt đơn mới (MD09)**.
   - Thời hạn lượt thanh toán trên VNPay là `expiresAt = createdAt + VNPAY_PAYMENT_TIMEOUT` (mặc định `15m`, cắt tròn giây chẵn), **không** bị kẹp theo `balanceDueAt`.
4. **Hiệu ứng sau khi xác minh thành công (`SUCCEEDED + APPLIED`):**
   - **Giữ nguyên `booking.status = COMPLETED`** và trạng thái đối soát hiện có (`settlementStatus`; thường là `DRAFT`, có thể đang `ON_HOLD`). Backend **không** tự chốt đối soát UC47, mở giữ tiền hoặc chi trả NCC UC48.
   - **Gỡ chặn đặt đơn mới (MD09) ngay lập tức** nếu khách đang bị chặn do nợ quá hạn 70%.
   - Cập nhật nhất quán số liệu tra cứu đơn (`BookingViewService`) và báo cáo dashboard (`AdminDashboardRepository`).

---

## 2. Xác thực & phân quyền

Giống hoàn toàn [UC09_49_THANH_TOAN_COC_VNPAY.md mục 2](UC09_49_THANH_TOAN_COC_VNPAY.md#2-xác-thực-phân-quyền--khôi-phục-phiên-sau-redirect):
- Yêu cầu `Authorization: Bearer <accessJwt>` với vai trò `CUSTOMER`.
- Service đọc lại tài khoản trong DB, yêu cầu đồng thời: `accountType = CUSTOMER`, `status = ACTIVE`, `emailVerifiedAt != null`, và đúng chủ đơn (`booking.customer_id == currentAccount.id`).
- Kiểm tra sở hữu bằng truy vấn vô hướng trước khi khóa hàng `Booking (FOR UPDATE)` để chống lạm dụng khóa từ tài khoản lạ.
- Trang `/payments/result` sau khi quay về từ VNPay phải đợi **silent refresh** lấy lại `accessJwt` rồi mới gọi `GET /api/v1/customer/payments/{paymentId}`.

---

## 3. Khởi tạo / lấy lại lượt thanh toán 70% — `POST /api/v1/customer/bookings/{bookingId}/payments`

### 3.1. Request

```http
POST /api/v1/customer/bookings/3/payments
Authorization: Bearer <accessJwt-cua-customer>
Content-Type: application/json
```

```json
{
  "kind": "BALANCE",
  "clientRequestKey": "9e42b11c-7a2d-4c8f-9d01-33f6b81d22a0"
}
```

| Trường | Kiểu | Bắt buộc | Lưu ý quan trọng cho FE |
| --- | --- | --- | --- |
| `kind` | `"BALANCE"` | Có | Phải gửi `"BALANCE"` cho khoản 70% còn lại. |
| `clientRequestKey` | UUID v4 | Có | **Phải sinh UUID mới, tách biệt với `clientRequestKey` đã dùng khi trả cọc `DEPOSIT` của cùng đơn** (dùng lại khóa của `DEPOSIT` sẽ bị từ chối `409 IDEMPOTENCY_KEY_CONFLICT`). |

### 3.2. Quy tắc Idempotency & Chống thu trùng cho `BALANCE`
| Tình huống | HTTP | Hành vi của Backend |
| --- | --- | --- |
| Lượt `BALANCE` mới hợp lệ (trong hạn hoặc đã quá `balanceDueAt`) | `201 Created` | Tạo `PaymentTransaction` (`kind = BALANCE`, `status = PENDING`), ký URL VNPay với `expectedAmountVnd = booking.balanceAmountVnd` và trả `paymentUrl`. |
| Gửi lại **cùng `clientRequestKey` + `kind = BALANCE`** khi lượt cũ còn `CREATED`/`PENDING`, còn hạn `expiresAt`, đơn còn `COMPLETED` và chưa có `BALANCE APPLIED` | `200 OK` | Không tạo dòng mới, không kéo dài `expiresAt`; trả lại đúng lượt cũ kèm `paymentUrl` ký lại theo cùng `merchantReference`, `createdAt`, `expiresAt`. |
| Gửi lại **cùng `clientRequestKey` + `kind = BALANCE`** khi lượt cũ đã kết thúc (`SUCCEEDED`/`FAILED`/`EXPIRED`/`UNKNOWN`), đã quá `expiresAt`, hoặc đơn đã có `BALANCE APPLIED` | `200 OK` | Trả trạng thái đã xác minh của lượt cũ với `paymentUrl: null`. |
| Dùng lại **`clientRequestKey` của lượt `DEPOSIT` cũ** cho `kind = BALANCE` trên cùng đơn | `409 Conflict` | Mã lỗi `IDEMPOTENCY_KEY_CONFLICT`. |
| Gửi **`clientRequestKey` mới** khi đơn đang có lượt `BALANCE` ở trạng thái `CREATED`/`PENDING`/`UNKNOWN` | `409 Conflict` | Mã lỗi `PAYMENT_IN_PROGRESS` kèm `existingPaymentId`. |
| Gửi **`clientRequestKey` mới** sau khi lượt `BALANCE` cũ đã kết luận `FAILED` hoặc `EXPIRED` | `201 Created` | Cho phép tạo lượt mới để khách thanh toán lại bằng thẻ khác. |
| Đơn đã có khoản `BALANCE` ở trạng thái `SUCCEEDED + APPLIED` | `409 Conflict` | Mã lỗi `BOOKING_NOT_PAYABLE`. |

### 3.3. Response thành công — `201 Created` / `200 OK`

```json
{
  "success": true,
  "message": "Khởi tạo lượt thanh toán thành công",
  "data": {
    "id": 8,
    "bookingId": 3,
    "bookingStatus": "COMPLETED",
    "kind": "BALANCE",
    "processor": "VNPAY",
    "environment": "sandbox",
    "merchantReference": "NP20261207145500B3R84C19E2A",
    "clientRequestKey": "9e42b11c-7a2d-4c8f-9d01-33f6b81d22a0",
    "expectedAmountVnd": 700000,
    "receivedAmountVnd": null,
    "status": "PENDING",
    "allocationStatus": null,
    "refundDueVnd": null,
    "refundReason": null,
    "paymentUrl": "https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html?vnp_Amount=70000000&...",
    "expiresAt": "2026-12-07T08:10:00Z",
    "gatewayPaidAt": null,
    "succeededAt": null,
    "failureReason": null,
    "createdAt": "2026-12-07T07:55:00Z",
    "updatedAt": "2026-12-07T07:55:00Z"
  },
  "timestamp": "2026-12-07T07:55:00.145Z"
}
```

---

## 4. Đọc trạng thái & Đồng bộ QueryDR cho `BALANCE`

### 4.1. `GET /api/v1/customer/payments/{paymentId}` (Chỉ đọc)

Ví dụ sau khi IPN hoặc `/sync` xác minh thanh toán 70% thành công (`200 OK`):

```json
{
  "success": true,
  "message": "Lấy thông tin giao dịch thanh toán thành công",
  "data": {
    "id": 8,
    "bookingId": 3,
    "bookingStatus": "COMPLETED",
    "kind": "BALANCE",
    "processor": "VNPAY",
    "environment": "sandbox",
    "merchantReference": "NP20261207145500B3R84C19E2A",
    "expectedAmountVnd": 700000,
    "receivedAmountVnd": 700000,
    "status": "SUCCEEDED",
    "allocationStatus": "APPLIED",
    "refundDueVnd": 0,
    "refundReason": null,
    "expiresAt": "2026-12-07T08:10:00Z",
    "gatewayPaidAt": "2026-12-07T07:55:42Z",
    "succeededAt": "2026-12-07T07:55:46Z",
    "failureReason": null,
    "createdAt": "2026-12-07T07:55:00Z",
    "updatedAt": "2026-12-07T07:55:46Z"
  },
  "timestamp": "2026-12-07T07:55:48.000Z"
}
```

### 4.2. `POST /api/v1/customer/payments/{paymentId}/sync` (QueryDR)
- Dùng y hệt `DEPOSIT`: không body, rate-limit theo `VNPAY_SYNC_MIN_INTERVAL` (mặc định `10s`, vượt ngưỡng trả `429 PAYMENT_SYNC_TOO_SOON` + `Retry-After`), gọi VNPay QueryDR ngoài khóa DB và đi qua cùng bộ đối soát với IPN.
- Nếu đã `SUCCEEDED`, trả ngay `200 OK` không gọi lại VNPay.

---

## 5. Xử lý kết quả IPN / QueryDR & tiền ngoại lệ cho `BALANCE`

| Tình huống IPN / QueryDR cho `BALANCE` | `status` | `allocationStatus` | `refundDueVnd` / `refundReason` | `bookingStatus` & MD09 |
| --- | --- | --- | --- | --- |
| Đúng số tiền `balanceAmountVnd`, đơn `COMPLETED`, có cọc `APPLIED`, chưa có `BALANCE APPLIED` *(kể cả sau `balanceDueAt`)* | `SUCCEEDED` | `APPLIED` | `0` / `null` | Giữ `COMPLETED` và trạng thái đối soát hiện có; **gỡ chặn MD09 ngay** |
| Sai số tiền (`received != expected`) | `SUCCEEDED` | `RETURN_REQUIRED` | Bằng `receivedAmountVnd` / `AMOUNT_MISMATCH` | Giữ `COMPLETED`; **không** gỡ chặn MD09 (`IPN` trả `RspCode: 04`) |
| Thu trùng (đơn đã có khoản `BALANCE APPLIED` khác) | `SUCCEEDED` | `RETURN_REQUIRED` | Bằng `receivedAmountVnd` / `DUPLICATE` | Giữ `COMPLETED`; bảo toàn tiền để hoàn đủ |
| Tiền `BALANCE` về khi đơn không ở `COMPLETED` (vd `CANCELLED`) hoặc thiếu cọc `DEPOSIT APPLIED` | `SUCCEEDED` | `RETURN_REQUIRED` | Bằng `receivedAmountVnd` / `INVALID_PHASE` | Không đổi trạng thái đơn; bảo toàn tiền để hoàn đủ |
| Lỗi thẻ (`51` không đủ số dư, `12` bị khóa, `13` sai OTP, `24` khách hủy, `ts=02` từ chối/thẻ hết hạn...) | `FAILED` | `null` | `null` / `null` (`failureReason` tiếng Việt) | Giữ `COMPLETED`; chưa gỡ MD09; **cho phép tạo lượt mới** |
| Hết hạn lượt thanh toán (`rc=11` hoặc QueryDR `91` sau `expiresAt + grace`) | `EXPIRED` | `null` | `null` / `null` | Giữ `COMPLETED`; **cho phép tạo lượt mới** |
| Nghi ngờ gian lận (`rc=07`), giao dịch đảo/hoàn (`ts=04..09`), mâu thuẫn bằng chứng | `UNKNOWN` | `null` | `null` / `null` (`GatewayEvent = NEEDS_REVIEW`) | Giữ `COMPLETED`; **chặn tạo lượt `BALANCE` mới** |

---

## 6. Ảnh hưởng tới đặt đơn mới (MD09), tra cứu đơn & Dashboard

1. **Chặn & gỡ chặn đặt đơn mới (`POST /api/v1/customer/bookings` — MD09):**
   - Khách bị chặn đặt đơn mới khi có ít nhất 1 đơn `COMPLETED` với `balance_due_at < now` chưa có giao dịch `BALANCE + SUCCEEDED + APPLIED`.
   - Giao dịch `BALANCE` ở trạng thái `PENDING`, `FAILED`, `EXPIRED`, `UNKNOWN`, hoặc `SUCCEEDED + RETURN_REQUIRED` (sai số tiền) **không** gỡ chặn.
   - Ngay khi `BALANCE` chuyển `SUCCEEDED + APPLIED`, khách đặt đơn mới lại bình thường ngay lập tức.
2. **Chi tiết đơn khách hàng (`GET /api/v1/customer/bookings/{bookingId}` / `BookingViewService`):**
   - Trước khi trả 70%: `paymentSummary.depositPaid = true`, `paymentSummary.balancePaid = false`, `paidAmountVnd = depositAmountVnd`.
   - Khi đang có lượt `BALANCE` ở `PENDING`/`UNKNOWN`: `paymentSummary.balancePaid = false`, `paymentSummary.refundDueVnd = null` (chưa kết luận).
   - Sau khi `BALANCE` thành `SUCCEEDED + APPLIED`: `paymentSummary.depositPaid = true`, `paymentSummary.balancePaid = true`, `paidAmountVnd = depositAmountVnd + balanceAmountVnd` (`100%`), `refundDueVnd = 0` *(nếu không có khoản trùng/sai tiền khác)*.
3. **Dashboard Admin (UC32 — `AdminDashboardRepository`):**
   - Khoản `balanceAmountVnd` tự động rời khỏi `sumCustomerOwedInTerm` (khi `balance_due_at >= now`) hoặc `sumCustomerOwedOverdue` (khi `balance_due_at < now`) và cộng vào `sumCollected` ngay khi `BALANCE` thành `SUCCEEDED + APPLIED`.

---

## 7. Bảng mã lỗi đặc thù cho UC43 (`BALANCE`)

*(Các mã lỗi chung `400`, `401`, `403`, `404`, `429`, `503` giống hoàn toàn [UC09_49_THANH_TOAN_COC_VNPAY.md mục 9](UC09_49_THANH_TOAN_COC_VNPAY.md#9-bảng-mã-lỗi-tổng-hợp-apierror--paymentapierror).)*

| HTTP | `code` | Khi nào xảy ra với `kind = BALANCE` |
| --- | --- | --- |
| `409` | `BOOKING_NOT_PAYABLE` | Đơn chưa `COMPLETED` (`PENDING_PROVIDER`, `PENDING_DEPOSIT`, `CONFIRMED`, `IN_PROGRESS`, `CANCELLED`, `EXPIRED`, `REJECTED`), đơn thiếu cọc hợp lệ (`DEPOSIT APPLIED`), hoặc đơn đã thanh toán xong `BALANCE APPLIED`. |
| `409` | `IDEMPOTENCY_KEY_CONFLICT` | Dùng lại `clientRequestKey` đã từng dùng cho lượt `DEPOSIT` của cùng đơn. |
| `409` | `PAYMENT_IN_PROGRESS` | Đơn đang có lượt `BALANCE` ở trạng thái `CREATED` / `PENDING` / `UNKNOWN` — response trả kèm `existingPaymentId` để FE chuyển tới trang theo dõi/đồng bộ. |
| `403` | `PAYMENT_FORBIDDEN` | Không phải chủ đơn, tài khoản không phải `CUSTOMER`, bị khóa (`SUSPENDED`) hoặc chưa xác thực email. |

---

## 8. Checklist tích hợp Frontend (TLam)

1. **Khi nào hiện nút "Thanh toán 70% còn lại (`balanceAmountVnd`)" trên chi tiết đơn:**
   - Hiện khi `booking.status === "COMPLETED"` **VÀ** `booking.paymentSummary?.depositPaid === true` **VÀ** `booking.paymentSummary?.balancePaid === false`.
   - Nếu `new Date() > new Date(booking.balanceDueAt)` và `balancePaid === false`: hiện thêm nhãn cảnh báo **"Quá hạn thanh toán 70% — vui lòng hoàn tất để tiếp tục đặt dịch vụ mới"**, nhưng **vẫn giữ nút thanh toán bật**!
   - Không hiện nút thanh toán khi `balancePaid === true` (hiển thị badge *"Đã thanh toán đủ 100%"*).
2. **Tách `clientRequestKey` giữa cọc và 70%:**
   - Lưu tách khóa idempotency theo cặp `(bookingId, kind)` (ví dụ `deposit_<bookingId>` và `balance_<bookingId>`) để không vô tình gửi nhầm UUID của lượt cọc sang `kind = "BALANCE"`.
3. **Trang `/payments/result` dùng chung cho cả `DEPOSIT` và `BALANCE`:**
   - Đọc `payment.kind` từ `GET /api/v1/customer/payments/{paymentId}` để đổi câu tiêu đề phù hợp:
     - `kind === "DEPOSIT"` + `SUCCEEDED + APPLIED` → *"Thanh toán cọc 30% thành công — Đơn đã được xác nhận (`CONFIRMED`)."*
     - `kind === "BALANCE"` + `SUCCEEDED + APPLIED` → *"Thanh toán 70% phần còn lại thành công — Đơn đã thanh toán đủ 100%."*
   - Nếu `kind === "BALANCE"` và `status` là `FAILED` hoặc `EXPIRED` trong khi `bookingStatus === "COMPLETED"`: hiển thị `payment.failureReason` và nút **"Thử thanh toán lại"** (sinh `clientRequestKey` UUID mới).
