# Nestify — UC46: Admin theo dõi và đối soát giao dịch cổng

**Phiên bản:** 1.0

**Ngày cập nhật:** 11/12/2026

**Backend:** Lâm · **Frontend:** Minh

**Phạm vi:** 6 API của `AdminPaymentController`, thuộc PAY-08. Các phản hồi và hành vi dưới đây lấy từ code hiện tại sau vòng [review PAY-08](../docs/PAY-08-REVIEW.md).

## 1. Tổng quan

Admin lọc giao dịch/sự kiện cổng, đọc bằng chứng, đồng bộ VNPay QueryDR, xử lý lại sự kiện đã lưu và đóng một khoản `UNKNOWN` sau khi đã đối soát xác nhận không thu tiền. UC46 **không** có API ép `SUCCEEDED`, phát lệnh hoàn tiền, sửa số tiền, chốt đối soát đơn hoặc chi trả NCC. Danh sách `refunds` chỉ đọc dữ liệu đã có; `refundDueVnd > 0` không có nghĩa đã hoàn tiền.

- Base URL local: `http://localhost:8080`; môi trường deploy dùng origin backend được cấp.
- Prefix khuyến nghị: `/api/v1/admin`; alias tương đương: `/api/admin`. Thay prefix cho **cả 6 endpoint**, không thêm `/v1` vào đường dẫn auth.
- JSON UTF-8; tiền là số nguyên VND. Ngày giờ dùng ISO-8601 `Instant`, ví dụ `2026-12-09T08:00:00Z` (15:00 giờ Việt Nam).
- Các GET chỉ đọc; không gọi VNPay hoặc tự đổi trạng thái. Response controller đặt `Cache-Control: no-store`. FE không lưu payload/audit vào bộ nhớ trình duyệt lâu dài.
- ID trong ví dụ là minh họa cho fixture PAY-08; email `.test`, số tiền, trạng thái và thời gian theo [test tích hợp](../backend/src/test/java/com/homeservice/payment/CustomerPaymentHistoryAndAdminReconciliationIntegrationTests.java). Thay ID bằng dữ liệu API thực tế; đây không phải kết quả giao dịch thật hay tài khoản được cấp sẵn.

### Danh sách API

| Method | Đường dẫn chính | Alias | Response `data` |
| --- | --- | --- | --- |
| GET | `/api/v1/admin/payments` | `/api/admin/payments` | `PageResponse<AdminPaymentSummaryResponse>` |
| GET | `/api/v1/admin/payments/{paymentId}` | `/api/admin/payments/{paymentId}` | `AdminPaymentDetailResponse` |
| GET | `/api/v1/admin/gateway-events` | `/api/admin/gateway-events` | `PageResponse<AdminGatewayEventResponse>` |
| POST | `/api/v1/admin/payments/{paymentId}/sync` | `/api/admin/payments/{paymentId}/sync` | `AdminPaymentDetailResponse` |
| POST | `/api/v1/admin/gateway-events/{eventId}/reprocess` | `/api/admin/gateway-events/{eventId}/reprocess` | `AdminGatewayEventResponse` |
| POST | `/api/v1/admin/payments/{paymentId}/resolve-failed` | `/api/admin/payments/{paymentId}/resolve-failed` | `AdminPaymentDetailResponse` |

Không có `GET /gateway-events/{eventId}`. Để đọc một sự kiện, dùng bản ghi từ danh sách hoặc `gatewayEvents` trong chi tiết payment. Bộ lọc danh sách event không có `eventId`.

## 2. Xác thực, cookie và CSRF

**Cả 6 API** yêu cầu access JWT `ROLE_ADMIN` và tài khoản `ADMIN + ACTIVE` trong DB, kể cả GET. JWT còn hạn không vượt qua được việc admin vừa bị khóa. Admin được đọc giao dịch toàn hệ thống; client không gửi `adminId` để quyết định người thao tác.

| Request | Bearer access JWT | CSRF |
| --- | --- | --- |
| Ba GET của UC46 | Bắt buộc | Không cần |
| Ba POST của UC46 | Bắt buộc | Cookie `XSRF-TOKEN` + header từ JSON `/api/auth/csrf` bắt buộc |

1. Đăng nhập theo [UC27](UC27_DANG_NHAP_ADMIN.md): `POST /api/auth/login/admin`.
2. Gọi `GET /api/auth/csrf` với `credentials: 'include'` / `withCredentials: true`. API trả trực tiếp `{"headerName":"X-XSRF-TOKEN","token":"<masked-token>"}` và cookie CSRF.
3. POST gửi `Authorization: Bearer <adminAccessJwt>`, cookie cùng phiên, và `<headerName>: <token>` từ JSON. `XSRF-TOKEN` là cookie HttpOnly; **không** đọc `document.cookie` để lấy token. Token JSON đã che XOR nên không so sánh với chuỗi cookie.
4. Sau login/logout hoặc thay phiên, lấy lại CSRF. Khi access hết hạn, dùng refresh theo hợp đồng auth; không gửi refresh JWT vào API nghiệp vụ.

Nếu thiếu cả JWT lẫn CSRF, POST có thể bị trả `403 CSRF_INVALID` trước bước kiểm tra JWT. Không suy luận “token admin còn hợp lệ” chỉ từ một lỗi CSRF. Sau khi cookie/header CSRF đúng, thiếu JWT là `401`, sai role hoặc admin không ACTIVE là `403`.

CORS nhận các origin trong `FRONTEND_ORIGINS`, bật credentials; mặc định local `http://localhost:5173`. Header `Retry-After` đã được expose. Frontend ở cổng/host khác phải nằm trong danh sách origin cho phép. Nguồn: [SecurityConfig](../backend/src/main/java/com/homeservice/config/SecurityConfig.java), [CsrfController → csrf()](../backend/src/main/java/com/homeservice/auth/controller/CsrfController.java#L13), [CorsConfig](../backend/src/main/java/com/homeservice/config/CorsConfig.java), [AdminAccountGuard](../backend/src/main/java/com/homeservice/admin/service/AdminAccountGuard.java).

Các cURL bên dưới dùng biến placeholder do người tích hợp tự đặt:

```bash
API_BASE='http://localhost:8080'
ADMIN_ACCESS_JWT='<access-jwt-tu-login-admin>'
PAYMENT_ID=21
EVENT_ID=31
CSRF_COOKIE_JAR='/tmp/nestify-admin-cookies.txt'
curl -sS -c "$CSRF_COOKIE_JAR" "$API_BASE/api/auth/csrf"
# Đặt bằng đúng hai giá trị headerName/token từ JSON trên, không lấy token từ cookie jar.
CSRF_HEADER='X-XSRF-TOKEN'
CSRF_TOKEN='<masked-token-tu-json>'
```

## 3. Response và quy tắc dữ liệu chung

Mọi response **thành công** dưới đây là `200 OK`, bọc `StandardResponse<T>`:

```json
{"success":true,"message":"Thao tác thành công","data":{},"timestamp":"2026-12-09T08:00:00Z"}
```

`data` phải đọc theo schema từng endpoint. Ba GET dùng message mặc định `Thao tác thành công`. Lỗi là `ApiError` trực tiếp, không có wrapper `success/data`:

```json
{"code":"PAYMENT_NOT_FOUND","message":"Không tìm thấy giao dịch thanh toán.","fieldErrors":{}}
```

Phân trang trong `data`: `items` luôn là mảng; `page`, `size`, `totalElements`, `totalPages` là số nguyên. `page` bắt đầu từ 0, mặc định 0, số âm về 0. `size` mặc định 20; số <1 về 1, >100 về 100. Trang rỗng có `items: []`; không có dữ liệu thì `totalPages: 0`. Không có tham số đổi sort trong hai bộ lọc này.

- Khoảng thời gian là **[from, to)**: gồm mốc bắt đầu, không gồm mốc kết thúc. `from > to` trả `400 VALIDATION_ERROR`; bằng nhau hợp lệ nhưng khoảng rỗng. FE chuyển `datetime-local` sang ISO có múi giờ trước khi gửi. Nếu gửi offset `+07:00`, phải URL-encode dấu `+`.
- Các bộ lọc độc lập kết hợp bằng AND. `needsAttention=true` và `orphanOnly=true` bổ sung điều kiện; false hoặc bỏ qua không tạo bộ lọc đảo ngược.
- `null` của `receivedAmountVnd`, `refundDueVnd`, `processingFeeVnd` hoặc `remainingRefundVnd` nghĩa là chưa xác định/chưa có dữ liệu; không đổi thành 0 ở UI.
- `refundedAmountVnd` chỉ cộng `settledAmountVnd` của refund `SUCCEEDED`; `PENDING`, `UNKNOWN`, `FAILED` không được cộng vào số đã hoàn.
- Chi tiết: `remainingRefundVnd = refundDueVnd - refundedAmountVnd`, hoặc null nếu nghĩa vụ null. Số âm giữ nguyên để báo hoàn vượt nghĩa vụ; không dùng `Math.max(0, ...)`.

## 4. Chi tiết endpoint

### 4.1. Lọc giao dịch — `GET /api/v1/admin/payments`

**Nguồn:** [AdminPaymentController → listPayments()](../backend/src/main/java/com/homeservice/payment/controller/AdminPaymentController.java#L48) → [AdminPaymentService → listPaymentsForAdmin()](../backend/src/main/java/com/homeservice/payment/service/AdminPaymentService.java#L103) → [PaymentTransactionSpecification](../backend/src/main/java/com/homeservice/payment/repository/specification/PaymentTransactionSpecification.java). **Auth:** ADMIN ACTIVE; không có body.

| Query | Kiểu | Mặc định / cách lọc |
| --- | --- | --- |
| `bookingId`, `customerId` | Long, tùy chọn | So sánh đúng ID đơn/khách; không phải ID admin |
| `kind` | PaymentKind | `DEPOSIT` / `BALANCE` |
| `status` | PaymentStatus | So sánh đúng trạng thái |
| `allocationStatus` | PaymentAllocationStatus | So sánh đúng phân loại khoản thu |
| `refundReason` | RefundReason | So sánh đúng lý do phát sinh nghĩa vụ hoàn |
| `pendingRefundObligation` | Boolean | `true` lọc các giao dịch `SUCCEEDED` còn nợ sau khi trừ toàn bộ số tiền đã thực hoàn. |
| `needsAttention` | Boolean | `true` lọc giao dịch `UNKNOWN` hoặc giao dịch `SUCCEEDED` có `allocationStatus=UNRESOLVED` hoặc `refundDueVnd=null`. |
| `keyword` | String | Tìm chuỗi con trong `merchantReference`, `externalTransactionId`, `booking.bookingCode` hoặc email khách hàng. Bỏ khoảng trắng hai đầu, không phân biệt hoa thường. `%`/`_` được tìm như ký tự thường |
| `createdFrom`, `createdTo` | Instant ISO-8601 | `createdAt >= createdFrom`, `createdAt < createdTo` |
| `page`, `size` | Integer | 0 / 20, chuẩn hóa như mục 3 |

Sort cố định `createdAt DESC, id DESC`. Backend lấy refunds theo một query batch cho cả trang. Tổng quan dùng cùng điều kiện `needsAttention` để đếm khoản thu cần đối soát. Khoản thu đã xác định nghĩa vụ chỉ xuất hiện trong bộ lọc `pendingRefundObligation` khi còn tiền phải hoàn, kể cả khi đang có lệnh hoàn chờ xử lý.

**Response:** `StandardResponse<PageResponse<AdminPaymentSummaryResponse>>`; schema đầy đủ ở mục 6.1. Ví dụ một khoản đang chờ xác minh:

```json
{
  "success": true,
  "message": "Thao tác thành công",
  "data": {
    "items": [
      {
        "id": 21,
        "bookingId": 15,
        "bookingCode": "BK-20261209-ABC123",
        "bookingStatus": "PENDING_DEPOSIT",
        "customerId": 1,
        "customerEmail": "pay08-customer@nestify.test",
        "customerDisplayName": "CUSTOMER PAY08",
        "kind": "DEPOSIT",
        "processor": "VNPAY",
        "merchantReference": "PAY08-00000000-0000-4000-8000-000000000021",
        "externalTransactionId": null,
        "expectedAmountVnd": 300000,
        "receivedAmountVnd": null,
        "processingFeeVnd": null,
        "status": "UNKNOWN",
        "allocationStatus": null,
        "refundDueVnd": null,
        "refundedAmountVnd": 0,
        "hasPendingRefund": false,
        "refundReason": null,
        "expiresAt": "2026-12-09T08:15:00Z",
        "gatewayPaidAt": null,
        "succeededAt": null,
        "failureReason": null,
        "createdAt": "2026-12-09T08:00:00Z",
        "updatedAt": "2026-12-09T08:00:00Z"
      }
    ],
    "page": 0,
    "size": 20,
    "totalElements": 1,
    "totalPages": 1
  },
  "timestamp": "2026-12-09T08:00:00Z"
}
```

**Lỗi:** `400 VALIDATION_ERROR` cho enum/kiểu số/ngày không hợp lệ hoặc range đảo; `401/403` theo mục 7. ID lọc không có dữ liệu cho trang rỗng, không phải lỗi `PAYMENT_NOT_FOUND`.

```bash
curl -sS --get "$API_BASE/api/v1/admin/payments" \
  -H "Authorization: Bearer $ADMIN_ACCESS_JWT" \
  --data-urlencode 'needsAttention=true' --data-urlencode 'kind=DEPOSIT' \
  --data-urlencode 'createdFrom=2026-12-09T00:00:00Z' \
  --data-urlencode 'createdTo=2026-12-10T00:00:00Z' \
  --data-urlencode 'page=0' --data-urlencode 'size=20'
```

### 4.2. Chi tiết giao dịch — `GET /api/v1/admin/payments/{paymentId}`

**Nguồn:** [AdminPaymentController → paymentDetail()](../backend/src/main/java/com/homeservice/payment/controller/AdminPaymentController.java#L54) → [AdminPaymentService → getPaymentDetailForAdmin() / loadPaymentDetail()](../backend/src/main/java/com/homeservice/payment/service/AdminPaymentService.java#L117), [GatewayEventRepository → findRelatedToPayment()](../backend/src/main/java/com/homeservice/payment/repository/GatewayEventRepository.java). **Auth:** ADMIN ACTIVE; không query/body. Path `paymentId` là Long >0.

Trả `AdminPaymentDetailResponse` **phẳng**: toàn bộ field summary ở cấp `data`, cộng `remainingRefundVnd`, `refunds`, `gatewayEvents`, `auditLogs`; không có object `summary` lồng bên trong.

- Summary có thêm `refundBankAccountSubmitted`. Detail có `customerRefundBankAccount` chứa tài khoản hiện tại mà khách đã nhập. Thao tác chuyển khoản dùng snapshot của lệnh hoàn ở [UC50](UC50_HOAN_TIEN_KHACH_HANG.md).
- `refunds`: các lần hoàn gắn với payment, theo `createdAt ASC`; rỗng `[]` khi chưa có dữ liệu.
- `gatewayEvents`: event gắn trực tiếp payment **hoặc** cùng `(processor, merchantReference)`; mỗi ID một lần, sort `receivedAt ASC, id ASC`. Vì vậy có thể thấy event chưa có `paymentTransactionId` nhưng khớp tham chiếu.
- `auditLogs`: audit có `entityType=PAYMENT_TRANSACTION`, `entityId=paymentId`, sort `createdAt DESC`. Audit riêng của reprocess có `entityType=GATEWAY_EVENT`, **không nằm trong mảng này**; UC46 hiện không có API đọc riêng danh sách audit event.

**Response ví dụ** trước khi xử lý; các mảng rỗng hợp lệ:

```json
{
  "success": true,
  "message": "Thao tác thành công",
  "data": {
    "id": 21,
    "bookingId": 15,
    "bookingCode": "BK-20261209-ABC123",
    "bookingStatus": "PENDING_DEPOSIT",
    "customerId": 1,
    "customerEmail": "pay08-customer@nestify.test",
    "customerDisplayName": "CUSTOMER PAY08",
    "kind": "DEPOSIT",
    "processor": "VNPAY",
    "merchantReference": "PAY08-00000000-0000-4000-8000-000000000021",
    "externalTransactionId": null,
    "expectedAmountVnd": 300000,
    "receivedAmountVnd": null,
    "processingFeeVnd": null,
    "status": "UNKNOWN",
    "allocationStatus": null,
    "refundDueVnd": null,
    "refundedAmountVnd": 0,
    "hasPendingRefund": false,
    "refundReason": null,
    "expiresAt": "2026-12-09T08:15:00Z",
    "gatewayPaidAt": null,
    "succeededAt": null,
    "failureReason": null,
    "createdAt": "2026-12-09T08:00:00Z",
    "updatedAt": "2026-12-09T08:00:00Z",
    "remainingRefundVnd": null,
    "refunds": [],
    "gatewayEvents": [],
    "auditLogs": []
  },
  "timestamp": "2026-12-09T08:00:00Z"
}
```

**Lỗi:** `404 PAYMENT_NOT_FOUND` khi ID <=0/không tồn tại; `400 VALIDATION_ERROR` nếu path không phải Long; `401/403` theo mục 7.

```bash
curl -sS "$API_BASE/api/v1/admin/payments/$PAYMENT_ID" \
  -H "Authorization: Bearer $ADMIN_ACCESS_JWT"
```

### 4.3. Lọc sự kiện cổng — `GET /api/v1/admin/gateway-events`

**Nguồn:** [AdminPaymentController → listGatewayEvents()](../backend/src/main/java/com/homeservice/payment/controller/AdminPaymentController.java#L60) → [AdminPaymentService → listGatewayEventsForAdmin()](../backend/src/main/java/com/homeservice/payment/service/AdminPaymentService.java#L123) → [GatewayEventSpecification](../backend/src/main/java/com/homeservice/payment/repository/specification/GatewayEventSpecification.java). **Auth:** ADMIN ACTIVE; không có body.

| Query | Kiểu | Mặc định / cách lọc |
| --- | --- | --- |
| `processingStatus` | GatewayEventProcessingStatus | `RECEIVED`, `APPLIED`, `NEEDS_REVIEW` |
| `eventType` | GatewayEventType | `PAYMENT`, `REFUND`; đọc được REFUND nhưng không reprocess REFUND ở UC46 |
| `paymentTransactionId` | Long | Chỉ event liên kết trực tiếp payment đó; khác việc OR theo tham chiếu ở chi tiết payment |
| `orphanOnly` | Boolean | true: cả `paymentTransaction IS NULL` và `refund IS NULL` |
| `keyword` | String | Trim, không phân biệt hoa thường; chứa chuỗi trong `merchantReference`, `externalReference`, `eventKey`; `%`/`_` là ký tự thường |
| `receivedFrom`, `receivedTo` | Instant ISO-8601 | `receivedAt >= receivedFrom`, `receivedAt < receivedTo` |
| `page`, `size` | Integer | 0 / 20, chuẩn hóa như mục 3 |

Sort cố định `receivedAt DESC, id DESC`. `orphanOnly=true` không khẳng định mã đơn không tồn tại: đó là điều kiện hai liên kết còn null. Không ghép `orphanOnly=true` với `paymentTransactionId` để tìm event đã gắn payment.

**Response:** `PageResponse<AdminGatewayEventResponse>`. Cả list và mảng event trong detail đều có `verifiedPayload` dạng **chuỗi JSON** đã lọc dữ liệu nhạy cảm; không phải object JSON lồng. FE có thể `JSON.parse` để định dạng, có fallback nếu chuỗi không đọc được; render bằng text, không chèn HTML.

```json
{
  "success": true,
  "message": "Thao tác thành công",
  "data": {
    "items": [
      {
        "id": 31,
        "processor": "VNPAY",
        "eventKey": "IPN-ORPHAN-PAY08",
        "eventType": "PAYMENT",
        "paymentTransactionId": null,
        "refundId": null,
        "merchantReference": "ORDER-NOT-FOUND-PAY08",
        "externalReference": null,
        "processingStatus": "NEEDS_REVIEW",
        "receivedAt": "2026-12-09T08:00:00Z",
        "processedAt": null,
        "processingError": "ORDER_NOT_FOUND",
        "verifiedPayload": "{\"vnp_TxnRef\":\"ORDER-NOT-FOUND-PAY08\"}",
        "createdAt": "2026-12-09T08:00:00Z",
        "updatedAt": "2026-12-09T08:00:00Z"
      }
    ],
    "page": 0,
    "size": 20,
    "totalElements": 1,
    "totalPages": 1
  },
  "timestamp": "2026-12-09T08:00:00Z"
}
```

**Lỗi:** `400 VALIDATION_ERROR` cho enum/kiểu/range không hợp lệ; `401/403` theo mục 7. Trang rỗng là kết quả bình thường.

```bash
curl -sS --get "$API_BASE/api/v1/admin/gateway-events" \
  -H "Authorization: Bearer $ADMIN_ACCESS_JWT" \
  --data-urlencode 'processingStatus=NEEDS_REVIEW' --data-urlencode 'orphanOnly=true' \
  --data-urlencode 'page=0' --data-urlencode 'size=20'
```

### 4.4. Đồng bộ cổng — `POST /api/v1/admin/payments/{paymentId}/sync`

**Nguồn:** [AdminPaymentController → syncPayment()](../backend/src/main/java/com/homeservice/payment/controller/AdminPaymentController.java#L66) → [AdminPaymentService → syncPaymentForAdmin()](../backend/src/main/java/com/homeservice/payment/service/AdminPaymentService.java#L132), [PaymentReconciliationService](../backend/src/main/java/com/homeservice/payment/service/PaymentReconciliationService.java). **Auth:** ADMIN ACTIVE + cookie/header CSRF. Path `paymentId`: Long >0. **Không có request body.**

1. Kiểm tra admin đang hoạt động, ID và gateway đã bật. Nếu gateway đang tắt, trả `503 PAYMENT_GATEWAY_DISABLED`, kể cả payment đã SUCCEEDED.
2. Nếu payment đã `SUCCEEDED`, trả ngay chi tiết hiện tại, **không gọi QueryDR và không thêm audit sync**. Áp dụng cả `SUCCEEDED + UNRESOLVED/RETURN_REQUIRED`: nút sync không tự giải quyết khoản phải hoàn hay phân loại còn thiếu.
3. Với khoản chưa SUCCEEDED: áp cooldown theo payment ID, mặc định 10 giây (`VNPAY_SYNC_MIN_INTERVAL`), dùng chung limiter với `/sync` phía khách. Gọi HTTP QueryDR **ngoài transaction/khóa DB**.
4. Chỉ áp kết quả đã xác minh chữ ký, merchant và đúng mã giao dịch đã hỏi. Kết quả mới, event/booking/payment và audit `ADMIN_SYNC_PAYMENT` được commit **nguyên tử** trong cùng transaction ghi. Ghi audit lỗi thì thay đổi DB của thao tác cũng rollback.
5. Trả chi tiết mới nhất. `200` có thể vẫn `UNKNOWN`, hoặc `SUCCEEDED + RETURN_REQUIRED/UNRESOLVED`; không đổi màu “đã thanh toán đúng” chỉ dựa vào HTTP 200.

**Response:** `AdminPaymentDetailResponse`, ví dụ QueryDR đã xác minh cọc hợp lệ và xác nhận đơn:

```json
{
  "success": true,
  "message": "Đồng bộ trạng thái giao dịch thanh toán thành công",
  "data": {
    "id": 21,
    "bookingId": 15,
    "bookingCode": "BK-20261209-ABC123",
    "bookingStatus": "CONFIRMED",
    "customerId": 1,
    "customerEmail": "pay08-customer@nestify.test",
    "customerDisplayName": "CUSTOMER PAY08",
    "kind": "DEPOSIT",
    "processor": "VNPAY",
    "merchantReference": "PAY08-00000000-0000-4000-8000-000000000021",
    "externalTransactionId": "880001",
    "expectedAmountVnd": 300000,
    "receivedAmountVnd": 300000,
    "processingFeeVnd": null,
    "status": "SUCCEEDED",
    "allocationStatus": "APPLIED",
    "refundDueVnd": 0,
    "refundedAmountVnd": 0,
    "hasPendingRefund": false,
    "refundReason": null,
    "expiresAt": "2026-12-09T08:15:00Z",
    "gatewayPaidAt": "2026-12-09T08:00:00Z",
    "succeededAt": "2026-12-09T08:00:00Z",
    "failureReason": null,
    "createdAt": "2026-12-09T08:00:00Z",
    "updatedAt": "2026-12-09T08:00:00Z",
    "remainingRefundVnd": 0,
    "refunds": [],
    "gatewayEvents": [
      {
        "id": 31,
        "processor": "VNPAY",
        "eventKey": "src=QUERYDR|ref=PAY08-00000000-0000-4000-8000-000000000021|ext=880001|rc=00|ts=00|amt=300000|pay=20261209150000",
        "eventType": "PAYMENT",
        "paymentTransactionId": 21,
        "refundId": null,
        "merchantReference": "PAY08-00000000-0000-4000-8000-000000000021",
        "externalReference": "880001",
        "processingStatus": "APPLIED",
        "receivedAt": "2026-12-09T08:00:00Z",
        "processedAt": "2026-12-09T08:00:00Z",
        "processingError": null,
        "verifiedPayload": "{\"vnp_Amount\":\"30000000\",\"vnp_PayDate\":\"20261209150000\",\"vnp_ResponseCode\":\"00\",\"vnp_TransactionNo\":\"880001\",\"vnp_TransactionStatus\":\"00\",\"vnp_TxnRef\":\"PAY08-00000000-0000-4000-8000-000000000021\"}",
        "createdAt": "2026-12-09T08:00:00Z",
        "updatedAt": "2026-12-09T08:00:00Z"
      }
    ],
    "auditLogs": [
      {
        "id": 41,
        "adminId": 3,
        "adminDisplayName": "ADMIN PAY08",
        "action": "ADMIN_SYNC_PAYMENT",
        "reason": "Admin chủ động đồng bộ QueryDR",
        "changes": {
          "before": {
            "status": "UNKNOWN",
            "allocationStatus": null
          },
          "after": {
            "status": "SUCCEEDED",
            "allocationStatus": "APPLIED"
          },
          "gatewayOutcome": "SUCCEEDED",
          "reconciliationStatus": "APPLIED"
        },
        "createdAt": "2026-12-09T08:00:00Z"
      }
    ]
  },
  "timestamp": "2026-12-09T08:00:00Z"
}
```

**Lỗi:** `404 PAYMENT_NOT_FOUND`, `429 PAYMENT_SYNC_TOO_SOON` + header `Retry-After` số giây, `503 PAYMENT_GATEWAY_DISABLED`, `503 PAYMENT_GATEWAY_UNAVAILABLE`; `400` path sai kiểu và `401/403` chung. Khi mạng/response không rõ, GET lại chi tiết trước khi quyết định thao tác tiếp; không tạo lượt thu hoặc hoàn mới từ màn UC46.

```bash
curl -sS -X POST "$API_BASE/api/v1/admin/payments/$PAYMENT_ID/sync" \
  -b "$CSRF_COOKIE_JAR" -H "Authorization: Bearer $ADMIN_ACCESS_JWT" \
  -H "$CSRF_HEADER: $CSRF_TOKEN"
```

### 4.5. Xử lý lại bằng chứng — `POST /api/v1/admin/gateway-events/{eventId}/reprocess`

**Nguồn:** [AdminPaymentController → reprocessEvent()](../backend/src/main/java/com/homeservice/payment/controller/AdminPaymentController.java#L73) → [AdminPaymentService → reprocessGatewayEventForAdmin()](../backend/src/main/java/com/homeservice/payment/service/AdminPaymentService.java#L174) → [PaymentReconciliationService → prepareReprocess() / reprocessInTransaction()](../backend/src/main/java/com/homeservice/payment/service/PaymentReconciliationService.java#L171). **Auth:** ADMIN ACTIVE + cookie/header CSRF. Path `eventId`: Long >0. **Không có body.**

- Chỉ nhận event `PAYMENT`, trạng thái khác `APPLIED` (`RECEIVED`/`NEEDS_REVIEW`). `REFUND` hoặc event đã APPLIED trả `409 GATEWAY_EVENT_REPROCESS_NOT_ALLOWED`, kể cả khi trạng thái vừa đổi do thao tác đồng thời.
- Dùng bằng chứng đã lưu, không gọi lại HTTP VNPay và không sửa `verifiedPayload`. Không yêu cầu gateway đang bật.
- Thay đổi payment/booking/event và audit `ADMIN_REPROCESS_GATEWAY_EVENT` được ghi cùng transaction. Audit có `entityType=GATEWAY_EVENT`, `changes` gồm trạng thái trước/sau, `reconciliationStatus`, `paymentTransactionId` (có thể null).
- **Xử lý lại có thể vẫn trả `NEEDS_REVIEW` với HTTP 200**, ví dụ cọc đã thực thu nhưng thiếu tỷ lệ hoàn của đơn hủy. Hiển thị `processingError`; không giả APPLIED hoặc tự gửi POST lặp.

**Response:** `AdminGatewayEventResponse`. Ví dụ cùng một bằng chứng còn thiếu căn cứ xác định nghĩa vụ hoàn:

```json
{
  "success": true,
  "message": "Xử lý lại sự kiện cổng thanh toán hoàn tất",
  "data": {
    "id": 31,
    "processor": "VNPAY",
    "eventKey": "src=IPN|ref=PAY08-00000000-0000-4000-8000-000000000021|ext=880001|rc=00|ts=00|amt=300000|pay=20261209150000",
    "eventType": "PAYMENT",
    "paymentTransactionId": 21,
    "refundId": null,
    "merchantReference": "PAY08-00000000-0000-4000-8000-000000000021",
    "externalReference": "880001",
    "processingStatus": "NEEDS_REVIEW",
    "receivedAt": "2026-12-09T08:00:00Z",
    "processedAt": null,
    "processingError": "Thiếu tỷ lệ hoàn cọc hợp lệ của đơn đã hủy.",
    "verifiedPayload": "{\"vnp_Amount\":\"30000000\",\"vnp_PayDate\":\"20261209150000\",\"vnp_ResponseCode\":\"00\",\"vnp_TransactionNo\":\"880001\",\"vnp_TransactionStatus\":\"00\",\"vnp_TxnRef\":\"PAY08-00000000-0000-4000-8000-000000000021\"}",
    "createdAt": "2026-12-09T08:00:00Z",
    "updatedAt": "2026-12-09T08:00:00Z"
  },
  "timestamp": "2026-12-09T08:00:00Z"
}
```

**Lỗi:** `404 NOT_FOUND` cho ID <=0/không tồn tại; `409 GATEWAY_EVENT_REPROCESS_NOT_ALLOWED`; `400` path sai kiểu; `401/403` chung. Event mồ côi/mâu thuẫn bằng chứng có thể được lưu lại NEEDS_REVIEW và trả 200, không phải lúc nào cũng 404/409.

```bash
curl -sS -X POST "$API_BASE/api/v1/admin/gateway-events/$EVENT_ID/reprocess" \
  -b "$CSRF_COOKIE_JAR" -H "Authorization: Bearer $ADMIN_ACCESS_JWT" \
  -H "$CSRF_HEADER: $CSRF_TOKEN"
```

### 4.6. Đóng khoản chưa thu sau đối soát — `POST /api/v1/admin/payments/{paymentId}/resolve-failed`

**Nguồn:** [AdminPaymentController → resolveFailed()](../backend/src/main/java/com/homeservice/payment/controller/AdminPaymentController.java#L80) → [AdminPaymentService → resolveUnknownPaymentAsFailed()](../backend/src/main/java/com/homeservice/payment/service/AdminPaymentService.java#L198), [AdminResolveUnknownPaymentRequest](../backend/src/main/java/com/homeservice/payment/dto/request/AdminResolveUnknownPaymentRequest.java), [ManualPaymentResolution](../backend/src/main/java/com/homeservice/payment/service/ManualPaymentResolution.java). **Auth:** ADMIN ACTIVE + cookie/header CSRF. Path `paymentId`: Long >0.

**Body bắt buộc**, `Content-Type: application/json`:

| Field | Kiểu | Validation |
| --- | --- | --- |
| `reason` | String, bắt buộc | Không blank, 10–500 ký tự; service trim và kiểm tra lại 10–500 sau trim. Chỉ thêm khoảng trắng để đủ độ dài vẫn bị từ chối |

```json
{"reason":"Da kiem tra cong VNPay, khach khong bi tru tien"}
```

Chỉ dùng sau khi admin đã kiểm tra cổng/chứng từ và xác nhận chưa thu tiền. FE cần hộp xác nhận nêu rõ `UNKNOWN → FAILED`; không dùng nút này để giải quyết giao dịch đang có tiền hoặc giao dịch còn thao tác tại cổng.

1. Backend khóa/kiểm tra lại payment; **chỉ UNKNOWN được chuyển FAILED**. Mọi trạng thái khác, bao gồm CREATED/PENDING/FAILED/EXPIRED/SUCCEEDED, trả 409. Không có tham số chọn trạng thái tùy ý.
2. Giữ các trường tiền/phân loại hiện có; với UNKNOWN hợp lệ, `receivedAmountVnd`, `allocationStatus`, `refundDueVnd` vẫn null. Lý do admin nhập được lưu trong audit; `failureReason` admin nhận thêm nhãn đóng và có thể giữ lý do cổng trước đó.
3. Đóng các event NEEDS_REVIEW mang cùng bằng chứng UNKNOWN đã được đối soát, lưu `resolvedEventIds` cùng snapshot trước/sau và `bookingId` trong audit `ADMIN_RESOLVE_UNKNOWN_PAYMENT_FAILED`. Event được đánh dấu APPLIED ở đây nghĩa là **đã xử lý quyết định đối soát**, không phải đã thu tiền.
4. Bằng chứng cũ đã được ghi nhận trong quyết định này không tự mở lại khoản FAILED, kể cả IPN/QueryDR khác kênh. **Bằng chứng thu tiền mới hợp lệ đến muộn vẫn được ghi nhận**, có thể làm payment SUCCEEDED hoặc phát sinh nghĩa vụ hoàn theo điều kiện đơn; quyết định admin không xóa được tiền thật.
5. Nếu đơn đã quá hạn, backend có thể chuyển booking sang EXPIRED cùng transaction. Đóng khoản UNKNOWN chỉ cho phép khách tạo lượt mới khi booking và mọi điều kiện thanh toán còn hợp lệ; không hứa luôn trả lại được.
6. Thay đổi và audit commit nguyên tử. Trả `AdminPaymentDetailResponse` mới nhất.

**Response ví dụ** khoản UNKNOWN chưa có event được đánh dấu đóng (`resolvedEventIds: []` hợp lệ):

```json
{
  "success": true,
  "message": "Đã đóng giao dịch UNKNOWN thành FAILED sau đối soát",
  "data": {
    "id": 21,
    "bookingId": 15,
    "bookingCode": "BK-20261209-ABC123",
    "bookingStatus": "PENDING_DEPOSIT",
    "customerId": 1,
    "customerEmail": "pay08-customer@nestify.test",
    "customerDisplayName": "CUSTOMER PAY08",
    "kind": "DEPOSIT",
    "processor": "VNPAY",
    "merchantReference": "PAY08-00000000-0000-4000-8000-000000000021",
    "externalTransactionId": "880003",
    "expectedAmountVnd": 300000,
    "receivedAmountVnd": null,
    "processingFeeVnd": null,
    "status": "FAILED",
    "allocationStatus": null,
    "refundDueVnd": null,
    "refundedAmountVnd": 0,
    "hasPendingRefund": false,
    "refundReason": null,
    "expiresAt": "2026-12-09T08:15:00Z",
    "gatewayPaidAt": null,
    "succeededAt": null,
    "failureReason": "Admin đã đóng UNKNOWN thành FAILED sau đối soát.",
    "createdAt": "2026-12-09T08:00:00Z",
    "updatedAt": "2026-12-09T08:00:00Z",
    "remainingRefundVnd": null,
    "refunds": [],
    "gatewayEvents": [],
    "auditLogs": [
      {
        "id": 41,
        "adminId": 3,
        "adminDisplayName": "ADMIN PAY08",
        "action": "ADMIN_RESOLVE_UNKNOWN_PAYMENT_FAILED",
        "reason": "Da kiem tra cong VNPay, khach khong bi tru tien",
        "changes": {
          "before": {
            "status": "UNKNOWN",
            "failureReason": null,
            "externalTransactionId": "880003"
          },
          "after": {
            "status": "FAILED",
            "failureReason": "Admin đã đóng UNKNOWN thành FAILED sau đối soát.",
            "externalTransactionId": "880003"
          },
          "bookingId": 15,
          "resolvedEventIds": []
        },
        "createdAt": "2026-12-09T08:00:00Z"
      }
    ]
  },
  "timestamp": "2026-12-09T08:00:00Z"
}
```

**Lỗi:** `400 VALIDATION_ERROR` cho lý do thiếu/blank/ngắn/dài; JSON sai cú pháp `400 BAD_REQUEST`; `404 PAYMENT_NOT_FOUND` cho payment ID <=0/không tồn tại; `404 NOT_FOUND` nếu booking liên quan không còn tồn tại; `409 PAYMENT_RESOLUTION_NOT_ALLOWED` cho trạng thái không phải UNKNOWN; `401/403` chung.

```bash
curl -sS -X POST "$API_BASE/api/v1/admin/payments/$PAYMENT_ID/resolve-failed" \
  -b "$CSRF_COOKIE_JAR" -H "Authorization: Bearer $ADMIN_ACCESS_JWT" \
  -H "$CSRF_HEADER: $CSRF_TOKEN" -H 'Content-Type: application/json' \
  --data '{"reason":"Da kiem tra cong VNPay, khach khong bi tru tien"}'
```

## 5. Luồng tích hợp FE

1. **Hàng chờ giao dịch.** FE chỉ bật một bộ lọc nhanh mỗi lần. Gửi `needsAttention=true` để xem giao dịch cần kiểm tra hoặc `pendingRefundObligation=true` để xem khoản còn phải hoàn. Bấm lại bộ lọc đang chọn để bỏ lọc. Chọn giao dịch rồi GET detail để xem nghĩa vụ hoàn và số thực hoàn.
2. **Chưa rõ cổng đã thu:** admin bấm sync một lần, khóa nút trong lúc chờ; thay detail bằng response mới và reload list. Với 429, chờ `Retry-After`. GET làm mới không gọi cổng; không tự polling POST QueryDR.
3. **Sự kiện cần xử lý:** GET gateway-events với `processingStatus=NEEDS_REVIEW`; có thể bật orphanOnly. Đọc payload/error; chỉ bật reprocess cho PAYMENT chưa APPLIED. Sau POST, thay event bằng response, reload list; giữ cảnh báo nếu còn NEEDS_REVIEW. Một sự kiện đã APPLIED có thể rời bộ lọc đang xem.
4. **Đối soát xác nhận không thu:** chỉ khi payment UNKNOWN, yêu cầu reason, xác nhận rồi resolve-failed. Reload detail/list; giữ khả năng ghi nhận tiền thật đến muộn. Không cho admin chọn SUCCEEDED bằng tay.
5. **Trường hợp đã thu nhưng nghĩa vụ chưa rõ:** sync trên SUCCEEDED chỉ đọc lại. Có thể xem/reprocess event đang NEEDS_REVIEW sau khi căn cứ nghiệp vụ đã được bổ sung; UC46 không cung cấp API tùy ý nhập tỷ lệ hoàn hoặc sửa số tiền.
6. Khi POST trả kết quả, invalidate/hủy GET chi tiết cũ trước khi áp DTO mới hoặc tải GET mới, để phản hồi UNKNOWN đến muộn không ghi đè kết quả FAILED vừa được backend xác nhận. Khi đổi lựa chọn/tài khoản hoặc rời trang, hủy GET cũ và bỏ kết quả POST cũ khỏi lựa chọn mới. Hủy request FE không chứng minh server đã hủy thao tác. Nếu mất response POST, GET lại dữ liệu, không tự lặp thao tác ghi.

Phân biệt ba khái niệm:

| Field / giá trị | Ý nghĩa |
| --- | --- |
| `Payment.status=SUCCEEDED` | Khoản thực thu được backend xác minh; có thể là thu trùng/sai/muộn phải hoàn |
| `Payment.allocationStatus=APPLIED` | Khoản thu đã áp vào nghĩa vụ cọc/phần còn lại, có thể vẫn có nghĩa vụ hoàn do hủy |
| `GatewayEvent.processingStatus=APPLIED` | Bằng chứng/đối soát của event đã được xử lý hoặc bỏ qua hợp lệ; không tự suy payment SUCCEEDED |

## 6. Data models và enum

Các field sau có mặt trong JSON DTO; `null` được trả như null, không phải chuỗi. Ký hiệu **Có** ở cột nullable nghĩa là FE cần chấp nhận null. Các mảng trả [] khi không có dữ liệu. Không có `paymentUrl`, `clientRequestKey` hoặc `environment` trong DTO admin UC46.

### 6.1. `AdminPaymentSummaryResponse`

Nguồn: [DTO](../backend/src/main/java/com/homeservice/payment/dto/response/AdminPaymentSummaryResponse.java), [mapper trong AdminPaymentService](../backend/src/main/java/com/homeservice/payment/service/AdminPaymentService.java#L260).

| Field | Kiểu JSON | Nullable | Ý nghĩa |
| --- | --- | --- | --- |
| `id`, `bookingId` | integer | Không | ID payment/booking |
| `bookingCode` | string | Không | Mã đơn |
| `bookingStatus` | BookingStatus | Không | Vòng đời công việc, riêng với thanh toán |
| `customerId` | integer | Có | ID khách; mapper cho phép thiếu liên kết lịch sử |
| `customerEmail`, `customerDisplayName` | string | Có | Khách liên quan |
| `kind` | PaymentKind | Không | Cọc hoặc phần còn lại |
| `processor` | string | Không | Hiện là VNPAY |
| `merchantReference` | string | Không | Mã tham chiếu Nestify gửi cổng |
| `externalTransactionId` | string | Có | Mã giao dịch bên cổng nếu đã biết |
| `expectedAmountVnd` | integer | Không | Số tiền yêu cầu, từ snapshot đơn |
| `receivedAmountVnd` | integer | Có | Số thực thu đã xác minh |
| `processingFeeVnd` | integer | Có | Phí thực tế đã biết; null không phải phí 0 |
| `status` | PaymentStatus | Không | Trạng thái lượt thu |
| `allocationStatus` | PaymentAllocationStatus | Có | Phân loại khoản thực thu |
| `refundDueVnd` | integer | Có | Tổng nghĩa vụ hoàn của payment; chưa trừ số đã hoàn |
| `refundedAmountVnd` | integer | Không | Tổng thực hoàn thành công; mặc định 0 |
| `hasPendingRefund` | boolean | Không | Có refund PENDING/UNKNOWN |
| `refundReason` | RefundReason | Có | Căn cứ phát sinh nghĩa vụ hoàn |
| `expiresAt` | string Instant | Có | Hạn của lượt thu |
| `gatewayPaidAt`, `succeededAt` | string Instant | Có | Mốc cổng báo thu / mốc backend ghi nhận thành công |
| `failureReason` | string | Có | Lý do cổng/đối soát nguyên gốc dành cho admin; không chuyển sang response khách |
| `createdAt`, `updatedAt` | string Instant | Không | Mốc tạo/cập nhật bản ghi |

### 6.2. `AdminPaymentDetailResponse`

[DTO](../backend/src/main/java/com/homeservice/payment/dto/response/AdminPaymentDetailResponse.java) kế thừa **toàn bộ** mục 6.1, thêm:

| Field | Kiểu JSON | Nullable | Ý nghĩa |
| --- | --- | --- | --- |
| `remainingRefundVnd` | integer | Có | Nghĩa vụ trừ thực hoàn; giữ số âm |
| `refunds` | AdminRefundSummaryResponse[] | Không | Các lần hoàn của payment |
| `gatewayEvents` | AdminGatewayEventResponse[] | Không | Bằng chứng liên quan trực tiếp hoặc cùng tham chiếu |
| `auditLogs` | PaymentAuditLogResponse[] | Không | Audit PAYMENT_TRANSACTION, mới nhất trước |

### 6.3. `AdminGatewayEventResponse`

Nguồn: [DTO](../backend/src/main/java/com/homeservice/payment/dto/response/AdminGatewayEventResponse.java), [GatewayEvent](../backend/src/main/java/com/homeservice/payment/entity/GatewayEvent.java), [GatewayPayloadSanitizer](../backend/src/main/java/com/homeservice/payment/util/GatewayPayloadSanitizer.java).

| Field | Kiểu JSON | Nullable | Ý nghĩa |
| --- | --- | --- | --- |
| `id` | integer | Không | Event ID |
| `processor`, `eventKey` | string | Không | Cổng và key bằng chứng; FE coi key là chuỗi opaque |
| `eventType` | GatewayEventType | Không | PAYMENT / REFUND |
| `paymentTransactionId`, `refundId` | integer | Có | Liên kết payment/refund; null khi chưa khớp |
| `merchantReference`, `externalReference` | string | Có | Mã tham chiếu Nestify/bên cổng |
| `processingStatus` | GatewayEventProcessingStatus | Không | Trạng thái xử lý bằng chứng |
| `receivedAt` | string Instant | Không | Thời điểm nhận event |
| `processedAt` | string Instant | Có | Thời điểm xử lý đã được ghi nhận; không tự suy trạng thái từ field này |
| `processingError` | string | Có | Lý do cần review, lỗi xử lý hoặc ghi chú bỏ qua; không phải error code HTTP |
| `verifiedPayload` | string chứa JSON | Không | Bằng chứng đã lọc chữ ký, secret, token và số thẻ/tài khoản nhạy cảm trước khi lưu; giữ bất biến khi reprocess |
| `createdAt`, `updatedAt` | string Instant | Không | Mốc bản ghi |

### 6.4. `AdminRefundSummaryResponse`

Nguồn: [DTO](../backend/src/main/java/com/homeservice/payment/dto/response/AdminRefundSummaryResponse.java). Chỉ đọc, không phải hợp đồng phát lệnh hoàn.

| Field | Kiểu JSON | Nullable | Ý nghĩa |
| --- | --- | --- | --- |
| `id` | integer | Không | Refund ID |
| `processor`, `merchantRefundReference` | string | Không | Cổng và mã yêu cầu hoàn |
| `externalRefundId` | string | Có | Mã hoàn bên cổng hoặc mã giao dịch chuyển khoản ngân hàng |
| `amountVnd` | integer | Không | Tiền yêu cầu hoàn |
| `settledAmountVnd`, `processingFeeVnd` | integer | Có | Tiền thực hoàn / phí đã biết |
| `status` | RefundStatus | Không | Trạng thái lần hoàn |
| `requestedAt` | string Instant | Không | Mốc lập yêu cầu |
| `settledAt` | string Instant | Có | Mốc xác minh thực hoàn |
| `processedByAdminId` | integer | Có | Admin xử lý nếu có |
| `processedByAdminEmail` | string | Có | Email admin xử lý |
| `failureReason` | string | Có | Lý do nội bộ dành cho admin |
| `createdAt`, `updatedAt` | string Instant | Không | Mốc bản ghi |

### 6.5. `PaymentAuditLogResponse`

Nguồn: [DTO](../backend/src/main/java/com/homeservice/payment/dto/response/PaymentAuditLogResponse.java), [AdminAuditLogService](../backend/src/main/java/com/homeservice/audit/service/AdminAuditLogService.java).

| Field | Kiểu JSON | Nullable | Ý nghĩa |
| --- | --- | --- | --- |
| `id` | integer | Không | ID audit |
| `adminId` | integer | Có | ID admin; mapper chấp nhận liên kết thiếu |
| `adminDisplayName` | string | Có | Tên admin |
| `action` | string | Không | Loại hành động |
| `reason` | string | Có | Giải trình dành cho admin |
| `changes` | object JSON | Có | Đã parse JSON từ bản ghi, **không phải chuỗi JSON**; field con tùy action |
| `createdAt` | string Instant | Không | Mốc audit |

Các action UC46:

| Action | Entity type | `changes` |
| --- | --- | --- |
| `ADMIN_SYNC_PAYMENT` | PAYMENT_TRANSACTION | `before`, `after`: status/allocationStatus; `gatewayOutcome`, `reconciliationStatus` |
| `ADMIN_REPROCESS_GATEWAY_EVENT` | GATEWAY_EVENT | `beforeProcessingStatus`, `afterProcessingStatus`, `reconciliationStatus`, `paymentTransactionId` |
| `ADMIN_RESOLVE_UNKNOWN_PAYMENT_FAILED` | PAYMENT_TRANSACTION | `before`, `after`: status/failureReason/externalTransactionId; `bookingId`, `resolvedEventIds` |

`gatewayOutcome` có thể là `SUCCEEDED`, `PENDING`, `FAILED`, `EXPIRED`, `NOT_FOUND`, `UNKNOWN` ([GatewayOutcome](../backend/src/main/java/com/homeservice/payment/gateway/GatewayOutcome.java)). `reconciliationStatus` có thể là `APPLIED`, `ALREADY_CONFIRMED`, `ORDER_NOT_FOUND`, `AMOUNT_MISMATCH_RECORDED`, `AMOUNT_MISMATCH_UNAPPLIED`, `UNKNOWN_OUTCOME_RECORDED`, `CONFLICT_NEEDS_REVIEW` ([ReconciliationResult.Status](../backend/src/main/java/com/homeservice/payment/service/PaymentReconciliationService.java#L70)); đây là kết quả xử lý được ghi trong audit, không thay cho các trạng thái payment/event.

`resolvedEventIds` có thể []; audit định dạng cũ có thể thiếu snapshot mới. FE hiển thị linh hoạt các key, không tự dựa vào lịch sử để ép trạng thái hiện tại.

### 6.6. Enum

Nguồn: [payment/enums](../backend/src/main/java/com/homeservice/payment/enums), [BookingStatus](../backend/src/main/java/com/homeservice/booking/enums/BookingStatus.java).

| Enum | Giá trị đầy đủ | Diễn giải |
| --- | --- | --- |
| PaymentKind | DEPOSIT, BALANCE | Cọc 30% / phần còn lại 70% |
| PaymentStatus | CREATED, PENDING, UNKNOWN, SUCCEEDED, FAILED, EXPIRED | Đã lập, chờ, chưa rõ, thực thu xác minh, không thành công, hết hạn |
| PaymentAllocationStatus | UNRESOLVED, APPLIED, RETURN_REQUIRED | Chưa phân loại/chốt nghĩa vụ; áp nghĩa vụ hợp lệ; khoản ngoài nghĩa vụ cần hoàn |
| RefundReason | CANCEL_POLICY, DUPLICATE, AMOUNT_MISMATCH, LATE_AFTER_EXPIRY, INVALID_PHASE | Chính sách hủy; thu trùng; sai tiền; tiền muộn sau hết hạn; sai giai đoạn |
| RefundStatus | PENDING, UNKNOWN, SUCCEEDED, FAILED | Chờ, chưa rõ, thực hoàn thành công, lần hoàn thất bại |
| GatewayEventType | PAYMENT, REFUND | Bằng chứng thu / hoàn |
| GatewayEventProcessingStatus | RECEIVED, APPLIED, NEEDS_REVIEW | Đã nhận, đã xử lý, cần kiểm tra tiếp |
| BookingStatus | PENDING_PROVIDER, PENDING_DEPOSIT, CONFIRMED, IN_PROGRESS, COMPLETED, CANCELLED, REJECTED, EXPIRED | Chờ NCC, chờ cọc, đã xác nhận, đang làm, hoàn thành, đã hủy, từ chối, hết hạn |

## 7. Mã lỗi và cách xử lý FE

Nguồn: [PaymentException](../backend/src/main/java/com/homeservice/payment/exception/PaymentException.java), [AdminPaymentController](../backend/src/main/java/com/homeservice/payment/controller/AdminPaymentController.java), [SecurityErrorHandler](../backend/src/main/java/com/homeservice/security/SecurityErrorHandler.java), [GlobalExceptionHandler](../backend/src/main/java/com/homeservice/common/exception/GlobalExceptionHandler.java).

| HTTP | `code` | Điều kiện / FE nên làm |
| --- | --- | --- |
| 400 | VALIDATION_ERROR | Enum/số/Instant sai; range đảo; reason không hợp lệ. Dùng `fieldErrors` nếu có, không retry nguyên request |
| 400 | BAD_REQUEST | JSON không đọc được; kiểm tra body |
| 401 | AUTHENTICATION_REQUIRED | Thiếu/hết hạn/sai access JWT; refresh theo auth một lần hoặc yêu cầu login |
| 403 | ACCESS_DENIED | Sai vai trò hoặc admin DB không ACTIVE; không tự lặp |
| 403 | CSRF_INVALID | POST thiếu/sai cookie/header. Lấy lại CSRF đúng phiên, giữ Bearer; kiểm tra CORS/cookie |
| 404 | PAYMENT_NOT_FOUND | Path payment <=0/không tồn tại; tải lại danh sách |
| 404 | NOT_FOUND | Event không tồn tại/<=0, hoặc booking liên quan không tồn tại |
| 409 | PAYMENT_RESOLUTION_NOT_ALLOWED | Resolve một payment không còn UNKNOWN; GET lại chi tiết, không đổi sang thao tác ép SUCCEEDED |
| 409 | GATEWAY_EVENT_REPROCESS_NOT_ALLOWED | Event REFUND hoặc đã APPLIED; làm mới danh sách |
| 409 | DATA_CONFLICT | Ràng buộc dữ liệu/xung đột DB bị chặn; GET lại trạng thái và báo review |
| 429 | PAYMENT_SYNC_TOO_SOON | Chưa hết cooldown; chờ header Retry-After, không spam sync |
| 503 | PAYMENT_GATEWAY_DISABLED | Gateway đang tắt; vẫn dùng GET đọc dữ liệu |
| 503 | PAYMENT_GATEWAY_UNAVAILABLE | QueryDR lỗi mạng/timeout hoặc bằng chứng không xác minh đúng tham chiếu; không suy đã thu/thất bại |

Ví dụ lỗi cooldown; `Retry-After: 10` là header response:

```json
{"code":"PAYMENT_SYNC_TOO_SOON","message":"Bạn vừa đồng bộ trạng thái giao dịch này. Vui lòng thử lại sau ít giây.","fieldErrors":{}}
```

Lỗi DB/audit ngoài các exception được ánh xạ có thể thành 5xx; không có mã lỗi nghiệp vụ riêng được cam kết cho mọi lỗi audit. Sau mất kết nối/5xx, FE đọc lại để phân biệt kết quả thực tế; không gán sẵn FAILED/SUCCEEDED. Tính nguyên tử DB không thay thế việc nhận lại response qua mạng.

## 8. Đối chiếu và điểm cần xác nhận

- Code hiện tại và [review](../docs/PAY-08-REVIEW.md) quyết định hợp đồng khi ví dụ/đoạn cũ trong [PAY-08-SPEC](../docs/PAY-08-SPEC.md) khác: sync/reprocess hiện ghi thay đổi và audit cùng transaction; reason resolve nằm trong audit; đánh dấu bằng chứng đã đối soát giúp giữ quyết định đóng trước event cũ. Không triển khai FE dựa trên lịch sử lỗi mô tả “trước khi sửa”.
- Đã đối chiếu sáu handler, DTO, entity, specifications, quyền/CSRF và test tích hợp về lọc, chống lộ dữ liệu, cooldown, resolve, event cũ/thu mới, NEEDS_REVIEW và rollback khi ghi audit lỗi. Lần viết tài liệu này **không chạy giao dịch/mutation hoặc chạy lại tests**.
- Kiểm chứng deploy: URL/backend origin, CORS/cookie HTTPS và quyền gọi QueryDR của tài khoản VNPay sandbox thực tế phải được đối chiếu theo môi trường nhận bàn giao. Tài liệu/test H2 + cổng giả lập không chứng minh tích hợp cổng thật đã nghiệm thu. Không có production base URL cố định được cam kết trong source.

## 9. Changelog

| Ngày | Phiên bản | Nội dung |
| --- | --- | --- |
| 11/12/2026 | 1.0 | Bàn giao đủ 6 API UC46, hai prefix, auth/CSRF, schema và null, luồng đối soát sau review, audit nguyên tử và xử lý bằng chứng cũ/mới |
