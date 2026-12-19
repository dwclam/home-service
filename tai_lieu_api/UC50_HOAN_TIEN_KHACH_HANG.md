# Nestify — UC50 · Khách cung cấp tài khoản nhận hoàn và admin hoàn tiền thủ công

**Phiên bản 1.0 · Cập nhật 12/12/2026 · Frontend khách hàng TLam · Frontend admin Minh**

## 1. Luồng thao tác

1. **Khách** mở lịch sử thanh toán của đơn. Chỉ hiển thị form nhập hoặc sửa tài khoản nhận hoàn khi **`canSubmitRefundBankAccount === true`**. Điều kiện áp dụng cho mọi nguồn phát sinh nghĩa vụ hoàn, kể cả thợ hủy, thu trùng và tiền về muộn. Form nằm ở màn lịch sử thanh toán.
2. **Admin** lọc các khoản còn nợ hoàn, xem tài khoản khách đã cung cấp rồi tạo lệnh. Backend tính số tiền còn phải hoàn của **giao dịch thu được chọn**, tạo lệnh `PENDING` và chụp thông tin tài khoản tại thời điểm đó.
3. **Admin** mở chi tiết lệnh, chuyển khoản bên ngoài theo đúng `accountNumberSnapshot` và `amountVnd`. Sau khi ngân hàng xác nhận chuyển thành công, admin nhập mã giao dịch để chốt `SUCCEEDED`. Nếu xác định chuyển thất bại, admin chọn mã lỗi và ghi lý do để chốt `FAILED`. Khi chưa rõ ngân hàng đã chuyển hay chưa, tra soát giao dịch trước khi thao tác tiếp.
4. **Khách** tải lại lịch sử. Hoàn thành công làm giảm số tiền còn phải hoàn. Nếu thất bại, khách thấy thông báo chuẩn bằng tiếng Việt và có thể sửa tài khoản khi cờ cho phép bật lại. Lần thử tiếp theo có ID và snapshot riêng.

## 2. Đường dẫn và xác thực

Base URL local `http://localhost:8080`. Prefix khách là `/api/v1/customer`. Admin dùng `/api/v1/admin` hoặc alias `/api/admin` với cùng đường dẫn con.

| Vai trò | Method | Đường dẫn sau prefix | Response `data` |
| --- | --- | --- | --- |
| Khách | GET | `/bookings/{bookingId}/payments` | Lịch sử UC45 và trạng thái tài khoản nhận hoàn |
| Khách | PUT | `/bookings/{bookingId}/refund-bank-account` | `CustomerRefundBankAccountResponse` |
| Admin | GET | `/payments?pendingRefundObligation=true` | Trang giao dịch thu còn phải hoàn |
| Admin | GET | `/payments/{paymentId}` | Chi tiết giao dịch thu và tài khoản hiện tại |
| Admin | POST | `/payments/{paymentId}/refunds` | Chi tiết lệnh mới, **201** |
| Admin | GET | `/refunds` | Trang lệnh hoàn |
| Admin | GET | `/refunds/{refundId}` | Chi tiết lệnh và audit |
| Admin | POST | `/refunds/{refundId}/confirm-succeeded` | Chi tiết lệnh đã thành công |
| Admin | POST | `/refunds/{refundId}/mark-failed` | Chi tiết lệnh đã thất bại |

- Mọi request gửi `Authorization: Bearer <accessJwt>` đúng vai trò. Khách phải sở hữu đơn và có tài khoản đang hoạt động, đã xác minh email. Tất cả API admin kiểm lại trạng thái `ADMIN + ACTIVE` trong DB.
- Với **mọi POST admin**, gọi `GET /api/auth/csrf` với `credentials: 'include'`, nhận cookie `XSRF-TOKEN` và JSON gồm `headerName`, `token`. Khi POST, gửi cookie cùng header có tên và giá trị lấy từ JSON. PUT của khách dùng Bearer hợp lệ, không cần CSRF.
- Request body dùng JSON. Response thành công bọc trong `{ "success": true, "message": "...", "data": ..., "timestamp": "..." }` và có `Cache-Control: no-store`. Các thao tác thành công trả HTTP 200, riêng tạo lệnh trả 201. Thời gian theo ISO-8601, tiền là số nguyên VND.

Hợp đồng lịch sử và xác thực quản trị chi tiết ở [UC45](UC45_LICH_SU_THANH_TOAN_HOAN_TIEN.md) và [UC46](UC46_ADMIN_DOI_SOAT_GIAO_DICH.md).

## 3. Khách nhập tài khoản và xem lịch sử

**PUT** `/api/v1/customer/bookings/10/refund-bank-account`

```json
{
  "bankName": "MB Bank",
  "accountNumber": " 0987 654 321 ",
  "accountHolderName": "Nguyễn Văn Đạt"
}
```

`bankName` dài 2–100 ký tự sau khi bỏ khoảng trắng hai đầu. `accountNumber` là **chuỗi** để giữ số 0 đầu, dài 6–30 chữ cái ASCII hoặc chữ số sau khi bỏ khoảng trắng. Backend chuẩn hóa chữ cái thành in hoa. Tên chủ tài khoản sau chuẩn hóa dài 2–150 ký tự, chỉ gồm A–Z và khoảng trắng. Nhập STK riêng trong `accountNumber` để các trường tên có thể hiển thị an toàn.

**Response 200** có `data` như sau. GET lịch sử cũng trả object này ở `data.refundBankAccount`, hoặc `null` nếu khách chưa nhập.

```json
{
  "bookingId": 10,
  "bankName": "MB Bank",
  "maskedAccountNumber": "******4321",
  "accountHolderName": "NGUYEN VAN DAT",
  "updatedAt": "2026-12-12T08:00:00Z"
}
```

| Trường lịch sử | Ý nghĩa cho FE |
| --- | --- |
| `totalRefundDueVnd` | Nghĩa vụ hoàn của đơn, `null` khi còn giao dịch chờ xác minh |
| `totalRefundedVnd` | Tổng thực hoàn của các lệnh `SUCCEEDED` |
| `remainingRefundVnd` | Nghĩa vụ trừ thực hoàn, có thể âm với dữ liệu đã hoàn dư |
| `hasPendingRefund` | Có ít nhất một lệnh `PENDING` hoặc `UNKNOWN` trên đơn |
| `canSubmitRefundBankAccount` | `true` khi nghĩa vụ đã xác định, còn phải hoàn > 0 và đơn không có lệnh mở |
| `payments[].refunds[]` | Mỗi lần hoàn có snapshot ngân hàng, số đã che, tên chủ tài khoản và `externalRefundId` khi thành công |

Tên trường snapshot phía khách là `bankNameSnapshot`, `maskedAccountNumberSnapshot`, `accountHolderNameSnapshot`. Dòng cũ có thể có snapshot `null`. Với `FAILED`, hiển thị nguyên `failureReason` từ **API khách**. Backend chuyển mã lỗi thành thông báo chuẩn, kể cả khi admin đã ghi chú đối soát.

## 4. Admin tạo lệnh và đọc chi tiết

**Chọn giao dịch.** `GET /payments?pendingRefundObligation=true` lọc các giao dịch `SUCCEEDED` có nghĩa vụ lớn hơn tổng đã thực hoàn. Lệnh đang chờ chuyển khoản vẫn xuất hiện trong bộ lọc này. FE dùng thêm `hasPendingRefund` và `refundBankAccountSubmitted` để quyết định thao tác. Chi tiết `GET /payments/{paymentId}` có `remainingRefundVnd` và `customerRefundBankAccount`, gồm `bankName`, `accountNumber`, `maskedAccountNumber`, `accountHolderName`, `updatedAt`, hoặc `null`.

**Tạo lệnh.** `POST /payments/{paymentId}/refunds` chấp nhận body rỗng, `{}` hoặc `{"note":"Đã đối chiếu tài khoản nhận hoàn"}`. Ghi chú tối đa 500 ký tự. Backend tự tính số tiền dưới khóa. Gửi `amountVnd` sẽ trả 400.

Ví dụ các trường dùng để chuyển khoản trong `data` của response 201 và `GET /refunds/{refundId}`:

```json
{
  "id": 31,
  "bookingId": 10,
  "paymentTransactionId": 10,
  "merchantRefundReference": "NR20261212150000P10R03b29f6a",
  "amountVnd": 150000,
  "status": "PENDING",
  "settledAmountVnd": null,
  "bankNameSnapshot": "MB Bank",
  "accountNumberSnapshot": "0987654321",
  "maskedAccountNumberSnapshot": "******4321",
  "accountHolderNameSnapshot": "NGUYEN VAN DAT"
}
```

**Danh sách lệnh.** `GET /refunds` trả `data.items`, `page`, `size`, `totalElements`, `totalPages`. Các tham số kết hợp bằng AND.

| Tham số | Quy tắc |
| --- | --- |
| `status` | `PENDING`, `UNKNOWN`, `SUCCEEDED`, `FAILED` |
| `bookingId`, `paymentTransactionId`, `customerId` | Khớp chính xác |
| `keyword` | Chuỗi con trong mã lệnh, mã chuyển khoản, mã giao dịch thu, mã đơn hoặc email khách hàng. Không phân biệt hoa thường, `%`, `_` và dấu gạch chéo ngược được tìm như ký tự thường |
| `requestedFrom`, `requestedTo` | Lọc theo `requestedAt`, gồm mốc đầu và loại mốc cuối. Mốc đầu sau mốc cuối trả 400 |
| `page`, `size` | Mặc định 0 và 20. Trang tối thiểu 0, kích thước giới hạn 1–100. Sắp xếp `createdAt DESC, id DESC` |

Mỗi dòng có `id`, `bookingId`, `bookingCode`, `paymentTransactionId`, `paymentMerchantReference`, `customerId`, `customerEmail`, `customerDisplayName`, `processor`, `merchantRefundReference`, `externalRefundId`, `amountVnd`, `settledAmountVnd`, `processingFeeVnd`, `status`, `requestedAt`, `settledAt`, `processedByAdminId`, `processedByAdminEmail`, `failureCode`, `failureReason`, `createdAt`, `updatedAt` và 3 trường snapshot đã che như phía khách.

**Chi tiết lệnh** có thêm `accountNumberSnapshot`, `paymentExpectedAmountVnd`, `paymentReceivedAmountVnd`, `paymentRefundDueVnd`, `paymentRefundReason` và `auditLogs[]`. Audit gồm `id`, `adminId`, `adminDisplayName`, `action`, `reason`, `changes`, `createdAt`. `changes` có thể là `null` với dữ liệu cũ. FE chỉ hiển thị STK đầy đủ trên màn chi tiết được cấp quyền.

## 5. Admin ghi nhận kết quả

**Đã chuyển thành công** — `POST /refunds/31/confirm-succeeded`

```json
{ "externalRefundId": "FT2634700001", "processingFeeVnd": 0, "note": "Đã kiểm tra biên lai" }
```

`externalRefundId` bắt buộc, 3–150 ký tự, bỏ khoảng trắng hai đầu và duy nhất theo `processor`. Mã chuyển khoản phải lấy từ biên lai và không được chứa STK nhận hoàn. `processingFeeVnd` tùy chọn, tối thiểu 0. `note` tùy chọn, tối đa 500 ký tự. Response 200 có `status = SUCCEEDED`, `settledAmountVnd = amountVnd`, `settledAt` và mã chuyển khoản. Backend ghi lệnh hoàn, tổng đã hoàn của đơn và audit trong cùng transaction. Dashboard và báo cáo đọc số thực hoàn theo `settledAt`.

**Chuyển thất bại** — `POST /refunds/31/mark-failed`

```json
{ "failureCode": "HOLDER_NAME_MISMATCH", "reason": "Ngân hàng báo tên người nhận không khớp khi đối chiếu." }
```

`reason` nội bộ bắt buộc, sau khi bỏ khoảng trắng hai đầu dài 10–500 ký tự. Các mã gồm `INVALID_BANK_ACCOUNT` (sai số tài khoản/ngân hàng), `HOLDER_NAME_MISMATCH` (sai tên), `BANK_REJECTED` (ngân hàng từ chối), `CANCELLED_BY_ADMIN` (tạm hủy để đối soát). Response 200 có `status = FAILED` và `failureCode`. Lệnh thất bại giữ nguyên snapshot, số tiền còn phải hoàn được giữ lại cho lần thử sau. Nếu mất kết nối sau khi gửi xác nhận, đọc lại chi tiết lệnh trước khi thao tác tiếp.

## 6. Mã lỗi cho FE

Lỗi nghiệp vụ có dạng `{"code":"REFUND_IN_PROGRESS","message":"Đang có lệnh hoàn tiền chờ xử lý."}`. Sau lỗi 409, tải lại lịch sử hoặc chi tiết liên quan.

| HTTP | `code` | Xử lý |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR`, `BAD_REQUEST` | Kiểm tra định dạng, độ dài, mã lỗi và JSON request |
| 401 / 403 | Lỗi xác thực, phân quyền hoặc `CSRF_INVALID` | Kiểm tra JWT, vai trò, trạng thái account và cookie/header CSRF |
| 403 | `PAYMENT_FORBIDDEN` | Kiểm tra chủ đơn, trạng thái khách và xác minh email |
| 404 | `NOT_FOUND`, `PAYMENT_NOT_FOUND`, `REFUND_NOT_FOUND` | Đơn, giao dịch hoặc lệnh hoàn không tồn tại |
| 409 | `REFUND_OBLIGATION_UNRESOLVED` | Chờ đối soát giao dịch thu |
| 409 | `REFUND_NOT_REQUIRED` | Nghĩa vụ bằng 0 hoặc đã hoàn đủ |
| 409 | `REFUND_IN_PROGRESS` | Đang có lệnh mở, đọc lại trạng thái trước khi sửa STK hoặc tạo lệnh |
| 409 | `REFUND_BANK_ACCOUNT_MISSING` | Chờ khách cung cấp tài khoản |
| 409 | `REFUND_STATUS_CONFLICT` | Lệnh đã chốt. Xem kết quả hiện tại |
| 409 | `REFUND_EXTERNAL_ID_CONFLICT` | Mã chuyển khoản đã gắn với lệnh khác. Đối chiếu lại biên lai |

## 7. Cấu hình khi triển khai

Trước khi chạy profile `prod` với `ddl-auto=validate`, áp dụng [SQL PAY-09](../backend/src/main/resources/db/manual/add_refund_constraints.sql) và cấp `BANK_ACCOUNT_ENCRYPTION_KEY` qua môi trường backend. Sinh khóa bằng `openssl rand -base64 32`, giữ cùng khóa giữa các instance và các lần khởi động để đọc được tài khoản và snapshot đã lưu. Bản triển khai đang có file môi trường cần bổ sung biến này.
