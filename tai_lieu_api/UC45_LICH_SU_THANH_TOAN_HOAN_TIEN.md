# Nestify — UC45: Lịch sử thanh toán và hoàn tiền của khách hàng

**Phiên bản:** 1.1 · **Cập nhật:** 21/12/2026 · **Backend:** Lâm

## 1. Phạm vi và xác thực

Khách có thể xem lịch sử theo giao dịch hoặc theo đơn đặt lịch.

| Method | Path | Dữ liệu |
| --- | --- | --- |
| GET | `/api/v1/customer/payments` | Danh sách giao dịch của người đang đăng nhập, có lọc và phân trang. |
| GET | `/api/v1/customer/payments/by-booking` | Danh sách phân trang theo đơn, kèm các lần thanh toán và hoàn tiền. |
| GET | `/api/v1/customer/payments/summary` | Tổng tiền đã thu, đã hoàn và số lượt đang mở trên toàn tài khoản. |
| GET | `/api/v1/customer/bookings/{bookingId}/payments` | Toàn bộ giao dịch, các lần hoàn và tổng thu/hoàn của một đơn thuộc khách. |

Base URL local: `http://localhost:8080`; môi trường triển khai dùng URL backend tương ứng. Không có alias controller `/api/customer/...` cho hai API này.

- Gửi `Authorization: Bearer <accessJwt>` với vai trò `CUSTOMER`. Backend kiểm tra lại account trong DB: đúng loại khách, `ACTIVE`, đã xác thực email. JWT còn hạn không bỏ qua việc tài khoản vừa bị khóa.
- Hai GET không cần CSRF hoặc request body. Khôi phục access token sau reload theo [hợp đồng xác thực khách](../docs/customer-auth.md); refresh vẫn dùng cookie HttpOnly và CSRF theo hợp đồng riêng.
- Khi FE chạy khác origin, thêm đúng origin vào `FRONTEND_ORIGINS` của backend; xem [cấu hình backend](../docs/backend-config.md). Không suy rằng mọi origin đều được phép gọi API.
- Thành công trả JSON UTF-8, `Cache-Control: no-store`. Tiền là số nguyên đồng VND; thời gian là chuỗi ISO-8601 có múi giờ, ví dụ `2026-12-11T07:59:00Z`. FE đổi sang giờ hiển thị phù hợp.
- Các API trên chỉ đọc dữ liệu backend, không tạo lượt thu, không gọi VNPay QueryDR, không đổi trạng thái đơn hoặc tiền. Đọc lịch sử không phụ thuộc việc bật cổng thu tiền.
- UC45 đọc các bản ghi hoàn của đơn. Luồng nhập tài khoản nhận hoàn, tạo lệnh và xác nhận chuyển khoản được mô tả trong [UC50](UC50_HOAN_TIEN_KHACH_HANG.md).

Tham chiếu ngoài UC45: `GET /api/v1/customer/payments/{paymentId}` để xem chi tiết một giao dịch và `POST /api/v1/customer/payments/{paymentId}/sync` để chủ động đồng bộ QueryDR đã có trong [UC09/UC49](UC09_49_THANH_TOAN_COC_VNPAY.md). Luồng tạo cọc và trả 70% xem thêm [UC43](UC43_THANH_TOAN_PHAN_CON_LAI.md). Không dùng POST `/sync` thay cho nút làm mới lịch sử GET.

## 2. API danh sách — `GET /api/v1/customer/payments`

**Nguồn:** [CustomerPaymentController.java → `getPayments()`](../backend/src/main/java/com/homeservice/payment/controller/CustomerPaymentController.java#L87), [CustomerPaymentService.java → `getPaymentsForCustomer()`](../backend/src/main/java/com/homeservice/payment/service/CustomerPaymentService.java), [CustomerPaymentSpecification.java](../backend/src/main/java/com/homeservice/payment/repository/specification/CustomerPaymentSpecification.java).

### Request

Tất cả query param đều tùy chọn; các bộ lọc kết hợp bằng AND.

| Param | Kiểu / mặc định | Quy tắc |
| --- | --- | --- |
| `bookingId` | `Long`, không lọc nếu bỏ qua | Phải là số nguyên dương. Chỉ xét giao dịch thuộc khách hiện tại và đơn này. |
| `keyword` | Chuỗi tối đa 100 ký tự | Tìm theo mã đơn, tên dịch vụ hoặc mã giao dịch. Số nguyên dương cũng được so với ID đơn. |
| `kind` | `PaymentKind`, không lọc | `DEPOSIT` hoặc `BALANCE`, đúng chữ hoa. |
| `status` | `PaymentStatus`, không lọc | Một giá trị ở mục 5. |
| `createdFrom` | `Instant`, không lọc | `createdAt >= createdFrom`, gồm mốc đầu. Gửi ISO-8601 có `Z` hoặc offset. |
| `createdTo` | `Instant`, không lọc | `createdAt < createdTo`, không gồm mốc cuối. Nếu có cả hai, đầu không được sau cuối; hai mốc bằng nhau trả danh sách rỗng. |
| `page` | integer, `0` | Đánh số từ 0; số âm được đưa về 0. |
| `size` | integer, `20` | Backend giới hạn `1..100`: `0`/âm thành 1, lớn hơn 100 thành 100. |

Không có bộ lọc `customerId`: danh tính lấy từ principal. Gửi thêm `customerId` không thay được phạm vi tài khoản. Không có tham số đổi thứ tự; backend cố định **`createdAt DESC, id DESC`**.

### Response — `200 OK`

`StandardResponse<PageResponse<CustomerPaymentListItemResponse>>`:

| Field | Kiểu | Nullable | Ý nghĩa |
| --- | --- | --- | --- |
| `success` | boolean | Không | `true`. |
| `message` | string | Không | `Lấy danh sách lịch sử thanh toán và hoàn tiền thành công`. |
| `timestamp` | ISO-8601 string | Không | Thời điểm tạo response. |
| `data` | object | Không | Trang kết quả bên dưới. |
| `data.items` | `CustomerPaymentListItemResponse[]` | Không | Các giao dịch trên trang; có thể `[]`. |
| `data.page` | integer | Không | Trang thực tế sau chuẩn hóa. |
| `data.size` | integer | Không | Kích thước trang thực tế sau chuẩn hóa. |
| `data.totalElements` | integer / long | Không | Tổng giao dịch **của khách này khớp toàn bộ bộ lọc**, không chỉ số phần tử trên trang. |
| `data.totalPages` | integer | Không | Tổng số trang; bằng 0 khi không có kết quả. |

Mỗi `items[]` chứa toàn bộ field của `CustomerPaymentHistoryItemResponse` ở mục 4, cộng đúng bốn field sau, cùng cấp JSON:

| Field | Kiểu | Nullable | Ý nghĩa |
| --- | --- | --- | --- |
| `bookingId` | integer / Long | Không | ID đơn sở hữu giao dịch. |
| `bookingCode` | string | Không | Mã đơn. |
| `bookingStatus` | `BookingStatus` | Không | Trạng thái đơn hiện tại. |
| `hasPendingRefund` | boolean | Không | Có lần hoàn `PENDING` hoặc `UNKNOWN` của giao dịch này. |

Đơn không tồn tại hoặc thuộc khách khác khi dùng làm **bộ lọc danh sách** trả `200`, `items: []`, `totalElements: 0`; không tiết lộ dữ liệu của chủ khác. Trang vượt phạm vi cũng có `items: []`, nhưng tổng vẫn là tổng kết quả khớp bộ lọc.

### Ví dụ

IDs/mã và thời gian minh họa dưới đây lấy từ fixture QA danh sách (`paymentId=120`, `bookingId=16`); số tiền và shape đã đối chiếu DTO/test. Đây là dữ liệu kiểm thử, không phải giao dịch VNPay thật.

```bash
curl --get 'http://localhost:8080/api/v1/customer/payments' \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H 'Accept: application/json' \
  --data-urlencode 'bookingId=16' \
  --data-urlencode 'kind=BALANCE' \
  --data-urlencode 'status=SUCCEEDED' \
  --data-urlencode 'createdFrom=2026-12-11T07:59:00Z' \
  --data-urlencode 'createdTo=2026-12-11T08:00:00Z' \
  --data-urlencode 'page=0' \
  --data-urlencode 'size=20'
```

```json
{
  "success": true,
  "message": "Lấy danh sách lịch sử thanh toán và hoàn tiền thành công",
  "timestamp": "2026-12-11T08:00:00Z",
  "data": {
    "items": [
      {
        "id": 120,
        "bookingId": 16,
        "bookingCode": "BK-QA-16",
        "bookingStatus": "COMPLETED",
        "hasPendingRefund": false,
        "kind": "BALANCE",
        "processor": "VNPAY",
        "environment": "sandbox",
        "merchantReference": "PAY08-LIST-QA-120",
        "expectedAmountVnd": 700000,
        "receivedAmountVnd": 700000,
        "status": "SUCCEEDED",
        "allocationStatus": "APPLIED",
        "refundDueVnd": 0,
        "refundedAmountVnd": 0,
        "remainingRefundVnd": 0,
        "refundReason": null,
        "expiresAt": "2026-12-11T07:59:00Z",
        "gatewayPaidAt": "2026-12-11T07:59:00Z",
        "succeededAt": "2026-12-11T07:59:00Z",
        "failureReason": null,
        "createdAt": "2026-12-11T07:59:00Z",
        "updatedAt": "2026-12-11T07:59:00Z",
        "refunds": []
      }
    ],
    "page": 0,
    "size": 20,
    "totalElements": 1,
    "totalPages": 1
  }
}
```

Luồng: backend xác minh khách → lọc cả dữ liệu lẫn tổng theo chủ tài khoản → trả trang và các lần hoàn của các giao dịch trên trang. Không suy tổng thu/hoàn của một đơn bằng cách cộng một trang danh sách.

### Phân trang theo đơn — `GET /api/v1/customer/payments/by-booking`

Dùng cùng tham số với mục 2. Đơn được chọn khi có ít nhất một giao dịch thỏa toàn bộ bộ lọc. Xếp theo thời gian tạo giao dịch khớp mới nhất, rồi theo ID đơn giảm dần. `size` và `totalElements` tính theo đơn.

Mỗi phần tử `data.items` có `bookingId`, `bookingCode`, `bookingStatus`, `serviceTitle`, `totalPaidVnd`, `depositPaid`, `balancePaid` và `payments`. Mảng `payments` chứa **tất cả giao dịch của đơn** theo schema ở mục 4, mới nhất trước. Khi lọc `kind=BALANCE`, khách vẫn xem được khoản cọc của cùng đơn. Tổng đã trả tính theo số tiền thực thu thành công trước khi trừ tiền hoàn.

## 3. API theo đơn — `GET /api/v1/customer/bookings/{bookingId}/payments`

**Nguồn:** [CustomerPaymentController.java → `getBookingPayments()`](../backend/src/main/java/com/homeservice/payment/controller/CustomerPaymentController.java#L73), [CustomerPaymentService.java → `getBookingPaymentsForCustomer()`](../backend/src/main/java/com/homeservice/payment/service/CustomerPaymentService.java), [PaymentTotals.java](../backend/src/main/java/com/homeservice/payment/util/PaymentTotals.java).

**Path:** `bookingId` là `Long` nguyên dương, bắt buộc. Không có query filter/phân trang và không có body. Backend kiểm tra đơn tồn tại và đúng chủ trước khi trả lịch sử. Đơn hợp lệ chưa có giao dịch trả `payments: []` và các tổng xác định bằng 0.

### Response — `200 OK`

Wrapper giữ `success`, `message`, `timestamp`, `data` như mục 2; `message` là `Lấy lịch sử thanh toán và hoàn tiền của đơn thành công`. `data` là `CustomerBookingPaymentsResponse`:

| Field | Kiểu | Nullable | Ý nghĩa |
| --- | --- | --- | --- |
| `bookingId` | integer / Long | Không | ID đơn. |
| `bookingCode` | string | Không | Mã đơn. |
| `bookingStatus` | `BookingStatus` | Không | Trạng thái hiện tại của đơn. |
| `totalAmountVnd` | integer / Long | Không | Tổng giá trị snapshot của đơn. |
| `depositAmountVnd` | integer / Long | Không | Nghĩa vụ cọc snapshot. |
| `balanceAmountVnd` | integer / Long | Không | Nghĩa vụ phần còn lại snapshot. |
| `depositPaid` | boolean | Không | Có `DEPOSIT + SUCCEEDED + APPLIED`. |
| `balancePaid` | boolean | Không | Có `BALANCE + SUCCEEDED + APPLIED`. |
| `hasOpenPayment` | boolean | Không | Có lượt thu `CREATED`, `PENDING` hoặc `UNKNOWN`. |
| `hasPendingRefund` | boolean | Không | Có lần hoàn `PENDING` hoặc `UNKNOWN`. |
| `canSubmitRefundBankAccount` | boolean | Không | Hiện form tài khoản nhận hoàn khi cờ bằng `true`. |
| `refundBankAccount` | object | Có | Tài khoản hiện tại của đơn, gồm `bookingId`, `bankName`, `maskedAccountNumber`, `accountHolderName`, `updatedAt`. |
| `totalPaidVnd` | integer / long | Không | Tổng `receivedAmountVnd` của mọi lượt `SUCCEEDED`, kể cả `RETURN_REQUIRED`. |
| `totalRefundDueVnd` | integer / Long | Có | Tổng nghĩa vụ hoàn; `null` khi chưa kết luận được. |
| `totalRefundedVnd` | integer / long | Không | Tổng `settledAmountVnd` đã biết của các refund `SUCCEEDED`; không cộng refund chờ/thất bại. |
| `remainingRefundVnd` | integer / Long | Có | `totalRefundDueVnd - totalRefundedVnd`; nghĩa vụ `null` thì kết quả `null`, hoàn vượt nghĩa vụ giữ số âm. |
| `payments` | `CustomerPaymentHistoryItemResponse[]` | Không | Toàn bộ lượt thu của đơn, **`createdAt ASC`**, từ cũ đến mới. |

`totalRefundDueVnd = null` khi còn lượt thu mở; hoặc có lượt `SUCCEEDED` với `allocationStatus=UNRESOLVED`, `refundDueVnd=null`, hay thiếu số thực thu. Khi đã xác định, cộng nghĩa vụ của các lượt `SUCCEEDED`. Backend dùng cùng cách tính với phần tóm tắt thanh toán trên chi tiết đơn.

### Ví dụ

Ví dụ một cọc hợp lệ dùng ID/mã fixture PAY-08 (`bookingId=15`, `paymentId=20`) và các snapshot 1.000.000/300.000/700.000 đồng trong test. Đơn đã xác nhận cọc, chưa thanh toán phần còn lại.

```bash
curl 'http://localhost:8080/api/v1/customer/bookings/15/payments' \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H 'Accept: application/json'
```

```json
{
  "success": true,
  "message": "Lấy lịch sử thanh toán và hoàn tiền của đơn thành công",
  "timestamp": "2026-12-11T08:00:00Z",
  "data": {
    "bookingId": 15,
    "bookingCode": "BK-PAY08-QA",
    "bookingStatus": "CONFIRMED",
    "totalAmountVnd": 1000000,
    "depositAmountVnd": 300000,
    "balanceAmountVnd": 700000,
    "depositPaid": true,
    "balancePaid": false,
    "hasOpenPayment": false,
    "hasPendingRefund": false,
    "totalPaidVnd": 300000,
    "totalRefundDueVnd": 0,
    "totalRefundedVnd": 0,
    "remainingRefundVnd": 0,
    "payments": [
      {
        "id": 20,
        "kind": "DEPOSIT",
        "processor": "VNPAY",
        "environment": "sandbox",
        "merchantReference": "PAY08-QA-20",
        "expectedAmountVnd": 300000,
        "receivedAmountVnd": 300000,
        "status": "SUCCEEDED",
        "allocationStatus": "APPLIED",
        "refundDueVnd": 0,
        "refundedAmountVnd": 0,
        "remainingRefundVnd": 0,
        "refundReason": null,
        "expiresAt": "2026-12-10T08:00:00Z",
        "gatewayPaidAt": null,
        "succeededAt": "2026-12-10T08:00:00Z",
        "failureReason": null,
        "createdAt": "2026-12-10T08:00:00Z",
        "updatedAt": "2026-12-10T08:00:00Z",
        "refunds": []
      }
    ]
  }
}
```

Các trường hợp tiền đã được integration test kiểm chứng:

| Dữ liệu | Thực thu | Nghĩa vụ hoàn | Đã hoàn | Còn phải hoàn |
| --- | ---: | ---: | ---: | ---: |
| Cọc 300.000 hợp lệ + BALANCE lệch 650.000 cần hoàn + một lượt UNKNOWN | 950.000 | `null` | 0 | `null` |
| Hết UNKNOWN, thêm BALANCE 700.000 hợp lệ, hoàn thành công 250.000 cho lượt lệch | 1.650.000 | 650.000 | 250.000 | 400.000 |
| Một cọc 300.000, nghĩa vụ hoàn 150.000 nhưng thực hoàn 200.000 | 300.000 | 150.000 | 200.000 | **-50.000** |

## 4. Schema giao dịch và từng lần hoàn

### `CustomerPaymentHistoryItemResponse`

Schema dùng cho `data.payments[]` của API theo đơn và là phần chung của `data.items[]` trong API danh sách. Các thuộc tính nullable vẫn được xuất với giá trị `null`.

| Field | Kiểu | Nullable | Ý nghĩa |
| --- | --- | --- | --- |
| `id` | integer / Long | Không | Payment ID để gọi GET chi tiết. |
| `kind` | `PaymentKind` | Không | Cọc hoặc phần còn lại. |
| `processor` | string | Không | Cổng xử lý; hiện có `VNPAY`. |
| `environment` | string | Không | Môi trường cổng đang cấu hình, ví dụ `sandbox`; không phải bằng chứng đã thu tiền. |
| `merchantReference` | string | Không | Mã tham chiếu lượt thu. |
| `expectedAmountVnd` | integer / Long | Không | Số tiền yêu cầu của lượt thu. |
| `receivedAmountVnd` | integer / Long | Có | Thực thu được xác minh; không đổi `null` thành 0. |
| `status` | `PaymentStatus` | Không | Kết quả lượt thu. |
| `allocationStatus` | `PaymentAllocationStatus` | Có | Phân loại tiền đã thu; có thể trống khi chưa thu thành công. |
| `refundDueVnd` | integer / Long | Có | Nghĩa vụ hoàn của giao dịch; `null` là chưa xác định, 0 là đã xác định không cần hoàn. |
| `refundedAmountVnd` | integer / long | Không | Tổng thực hoàn đã biết của refund `SUCCEEDED` thuộc giao dịch; mặc định 0. |
| `remainingRefundVnd` | integer / Long | Có | `refundDueVnd - refundedAmountVnd`; giữ `null` và số âm. |
| `refundReason` | `RefundReason` | Có | Lý do phát sinh nghĩa vụ hoàn. |
| `expiresAt` | ISO-8601 string | Có | Hạn của lượt thu; quá thời gian hiển thị không tự biến status thành `FAILED`/`EXPIRED`. |
| `gatewayPaidAt` | ISO-8601 string | Có | Thời điểm cổng ghi nhận trả tiền. |
| `succeededAt` | ISO-8601 string | Có | Thời điểm backend xác nhận thu thành công. |
| `failureReason` | string | Có | Thông báo dành cho khách; không phải ghi chú vận hành nội bộ. Hiện trả thông báo với `FAILED`, `EXPIRED`, `UNKNOWN`; các trạng thái còn lại trả `null`. |
| `createdAt` | ISO-8601 string | Không | Thời điểm tạo lượt thu, dùng khi lọc/sắp xếp. |
| `updatedAt` | ISO-8601 string | Không | Thời điểm cập nhật lượt thu. |
| `refunds` | `CustomerRefundItemResponse[]` | Không | Các lần hoàn của chính lượt thu, `createdAt ASC`; chưa có thì `[]`. |

### `CustomerRefundItemResponse`

| Field | Kiểu | Nullable | Ý nghĩa |
| --- | --- | --- | --- |
| `id` | integer / Long | Không | Refund ID. |
| `processor` | string | Không | Cổng xử lý hoàn. |
| `merchantRefundReference` | string | Không | Mã tham chiếu yêu cầu hoàn. |
| `externalRefundId` | string | Có | Mã chuyển khoản để khách tra cứu sau khi hoàn thành công. |
| `bankNameSnapshot`, `maskedAccountNumberSnapshot`, `accountHolderNameSnapshot` | string | Có | Ngân hàng, STK đã che và tên người nhận tại lúc tạo lệnh. |
| `amountVnd` | integer / Long | Không | Số tiền yêu cầu hoàn, chưa đồng nghĩa đã hoàn. |
| `settledAmountVnd` | integer / Long | Có | Thực hoàn đã ghi nhận; không suy từ `amountVnd`. |
| `status` | `RefundStatus` | Không | Trạng thái từng lần hoàn. |
| `requestedAt` | ISO-8601 string | Không | Thời điểm yêu cầu hoàn. |
| `settledAt` | ISO-8601 string | Có | Thời điểm hoàn thành. |
| `failureReason` | string | Có | Lệnh `FAILED` trả thông báo theo mã lỗi hoặc `Giao dịch hoàn tiền không thành công.` khi thiếu mã. Lệnh `UNKNOWN` trả `Giao dịch hoàn tiền đang chờ đối soát.` Các trạng thái còn lại trả `null`. |
| `createdAt` | ISO-8601 string | Không | Thời điểm tạo bản ghi. |

Ví dụ phần tử `refunds[]` lọc đúng allowlist Customer từ fixture QA (`id=51`, hoàn 250.000 đồng):

```json
{
  "id": 51,
  "processor": "VNPAY",
  "merchantRefundReference": "QA-REFUND-51",
  "amountVnd": 250000,
  "settledAmountVnd": 250000,
  "status": "SUCCEEDED",
  "requestedAt": "2026-12-10T08:00:00Z",
  "settledAt": "2026-12-10T08:00:00Z",
  "failureReason": null,
  "createdAt": "2026-12-10T08:00:00Z"
}
```

Nguồn schema: [DTO Customer](../backend/src/main/java/com/homeservice/payment/dto/response/CustomerPaymentHistoryItemResponse.java), [DTO list](../backend/src/main/java/com/homeservice/payment/dto/response/CustomerPaymentListItemResponse.java), [DTO theo đơn](../backend/src/main/java/com/homeservice/payment/dto/response/CustomerBookingPaymentsResponse.java), [DTO refund](../backend/src/main/java/com/homeservice/payment/dto/response/CustomerRefundItemResponse.java).

## 5. Enum và cách hiểu trạng thái

| Enum | Giá trị đầy đủ / ý nghĩa |
| --- | --- |
| `PaymentKind` | `DEPOSIT`: cọc 30%; `BALANCE`: phần còn lại 70%. |
| `PaymentStatus` | `CREATED`: đã khởi tạo; `PENDING`: đang chờ kết quả; `UNKNOWN`: chưa kết luận/cần đối soát; `SUCCEEDED`: đã xác minh thu tiền; `FAILED`: không thành công; `EXPIRED`: lượt đã hết hạn theo backend. |
| `PaymentAllocationStatus` | `APPLIED`: thu hợp lệ áp vào nghĩa vụ; `RETURN_REQUIRED`: khoản cần trả lại; `UNRESOLVED`: đã thu nhưng phân loại/nghĩa vụ chưa chốt. |
| `RefundReason` | `CANCEL_POLICY`: chính sách hủy; `DUPLICATE`: thu trùng; `AMOUNT_MISMATCH`: sai số tiền; `LATE_AFTER_EXPIRY`: tiền về muộn sau hết hạn; `INVALID_PHASE`: sai giai đoạn. |
| `RefundStatus` | `PENDING`: đang chờ; `UNKNOWN`: chưa rõ kết quả; `SUCCEEDED`: hoàn thành công; `FAILED`: lần hoàn không thành công. |
| `BookingStatus` | `PENDING_PROVIDER`, `PENDING_DEPOSIT`, `CONFIRMED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `REJECTED`, `EXPIRED`. |

`SUCCEEDED` riêng lẻ chỉ khẳng định thu tiền, chưa khẳng định áp vào cọc/70%. FE cần xét thêm `allocationStatus=APPLIED` hoặc dùng `depositPaid`/`balancePaid` từ API theo đơn. `COMPLETED` mô tả công việc hoàn thành, không đồng nghĩa đã thu đủ 70% hoặc đã hoàn/chi tiền.

## 6. Lỗi và xử lý FE

Lỗi dùng `ApiError`, không bọc `StandardResponse`: `code` string, `message` string, `fieldErrors` object từ tên field sang thông báo; không có lỗi field thì `{}`.

| HTTP / code | Áp dụng | Trường hợp / xử lý |
| --- | --- | --- |
| `400 VALIDATION_ERROR` | Danh sách | Enum/thời gian/kiểu số sai; `bookingId <= 0`; `createdFrom > createdTo`. Sửa filter, không refresh token. |
| `400 BAD_REQUEST` | Theo đơn | Path `bookingId` không chuyển được sang `Long`, ví dụ `abc`. Sửa ID. |
| `401 AUTHENTICATION_REQUIRED` | Cả hai | Thiếu, sai hoặc hết hạn access JWT. Khôi phục phiên theo auth; nếu refresh thất bại thì đăng nhập lại. |
| `403 ACCESS_DENIED` | Cả hai | JWT hợp lệ nhưng role `PROVIDER`/`ADMIN` không được gọi API Customer. |
| `403 PAYMENT_FORBIDDEN` | Cả hai | Account không còn hợp lệ/ACTIVE/đã xác thực; riêng API theo đơn cũng dùng mã này khi đơn thuộc khách khác. |
| `404 NOT_FOUND` | Theo đơn | `bookingId <= 0` hoặc không tồn tại. Không dùng mã `PAYMENT_NOT_FOUND` cho endpoint theo đơn. |

`page=-2`, `size=0` hoặc `size=500` là trường hợp chuẩn hóa, không phải lỗi 400. Một Booking ID hợp lệ về kiểu nhưng không thuộc khách khi lọc danh sách là kết quả rỗng 200, khác với gọi thẳng API theo đơn.

```json
{
  "code": "PAYMENT_FORBIDDEN",
  "message": "Bạn không có quyền xem lịch sử thanh toán của đơn đặt lịch này.",
  "fieldErrors": {}
}
```

## 7. Luồng tích hợp FE và bảo vệ dữ liệu

1. Trang `/customer/payments` gọi `GET /api/v1/customer/payments/by-booking?page=0&size=5` và `GET /api/v1/customer/payments/summary`. Hai số tổng ở đầu trang luôn tính trên toàn tài khoản.
2. Áp dụng filter mới thì đưa `page` về 0. Dùng `totalElements`/`totalPages` backend trả về cho phân trang. Giữ filter trên URL nếu cần back/forward; hủy hoặc bỏ response cũ khi đổi filter, trang, account hay đăng xuất.
3. Mở đơn để xem từng lần thanh toán. Hộp chi tiết dùng dữ liệu có sẵn và liên kết đến `/payments/result?paymentId=...`.
4. Truy cập `/customer/payments?bookingId=...` để xem lịch sử đầy đủ và thông tin tài khoản nhận hoàn qua API ở mục 3.
5. Nút làm mới lịch sử chỉ gọi GET. Giữ `null` là chưa xác định; giữ 0 là đã xác định bằng 0; giữ số âm khi hoàn vượt nghĩa vụ. Không tự xác nhận đã thu/hoàn theo URL quay về, thời gian trình duyệt, `amountVnd` hay `refundDueVnd`.

Response Customer chỉ có các field trong mục 2–4. Không có `paymentUrl`, `clientRequestKey`, `verifiedPayload`, `processingError`, `vnp_SecureHash`, `externalTransactionId`, phí nội bộ, thông tin admin xử lý hoặc audit. `failureReason` được backend chuyển thành thông báo cho khách; ghi chú đối soát nguyên văn không được chuyển sang FE Customer. Không nối DTO admin vào màn khách để bổ sung dữ liệu.

## 8. Kiểm chứng và giới hạn

Đã đối chiếu [CustomerPaymentHistoryAndAdminReconciliationIntegrationTests.java](../backend/src/test/java/com/homeservice/payment/CustomerPaymentHistoryAndAdminReconciliationIntegrationTests.java): quyền khách/chủ đơn, tổng và số âm, batch refund, danh sách theo principal và tổng đếm đúng chủ, chống đổi `customerId`, bộ lọc/mốc cuối không bao gồm, thứ tự khi trùng thời gian, phân trang, lỗi validation và lọc ghi chú nội bộ.

Log chạy offline ngày 11/12/2026 ghi **298 test, 0 failures, 0 errors, 0 skipped; BUILD SUCCESS**, trong đó suite PAY-08 có 33 test. Các test dùng **H2, MockMvc và VNPay giả lập trên localhost**; đây không phải nghiệm thu PostgreSQL hoặc giao dịch thu/hoàn VNPay Sandbox thật. Ví dụ ID/mã dựa trên fixture browser PAY-08 và fixture danh sách; số tiền 950.000/1.650.000/250.000/-50.000 được kiểm tra trong integration test.

Đối chiếu thêm [PAY-08-SPEC, mục 4.5 về API danh sách](../docs/PAY-08-SPEC.md), [UC09/UC49 cho chi tiết giao dịch và sync](UC09_49_THANH_TOAN_COC_VNPAY.md), [UC46 cho API đối soát admin](UC46_ADMIN_DOI_SOAT_GIAO_DICH.md). Kiểm thử trên môi trường thanh toán thật là bước nghiệm thu riêng.

**Changelog:** 11/12/2026 — v1.0: bàn giao hai API đọc UC45, phân trang theo principal, schema Customer, nghĩa vụ `null`/số dư âm và luồng danh sách → giao dịch/đơn.
