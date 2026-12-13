# UC48 · Duyệt và chuyển tiền chi trả cho Nhà cung cấp

Admin lập phiếu chi cho một đơn đã chốt đối soát ở UC47. Sau khi chuyển khoản thủ công theo thông tin ngân hàng trên phiếu, admin xác nhận mã giao dịch để ghi nhận thực chi. Nếu ngân hàng từ chối hoặc admin hủy trước khi gửi, admin ghi lý do thất bại. NCC xem được lịch sử các lần chi cho mình.

## Đường dẫn và quyền truy cập

Các đường dẫn dưới đây có tiền tố `/api/v1`. Có thể dùng tiền tố `/api` cho cả sáu API. Gửi access JWT qua `Authorization: Bearer <accessJwt>`. Mỗi POST yêu cầu cookie CSRF và header có tên `headerName`, giá trị `token` lấy từ `GET /api/auth/csrf`. Body JSON dùng `Content-Type: application/json`.

| Phương thức | Đường dẫn sau tiền tố | Kết quả |
| --- | --- | --- |
| GET | `/admin/payouts` | 200, danh sách phiếu chi có phân trang |
| GET | `/admin/payouts/{payoutId}` | 200, chi tiết phiếu và STK để chuyển tiền |
| POST | `/admin/bookings/{bookingId}/payouts` | 201, lập phiếu `PENDING`, gửi body rỗng |
| POST | `/admin/payouts/{payoutId}/confirm-succeeded` | 200, xác nhận tiền đã chuyển |
| POST | `/admin/payouts/{payoutId}/mark-failed` | 200, lưu lý do chuyển thất bại hoặc hủy trước khi gửi |
| GET | `/provider/payouts` | 200, lịch sử của NCC đăng nhập |

Backend kiểm tra tài khoản admin đang hoạt động trên cả năm API. NCC cần có tài khoản đang hoạt động và đã đổi mật khẩu lần đầu. Các response có `Cache-Control: no-store`. Đơn vị tiền là VND nguyên, thời gian theo ISO 8601.

## Lập lệnh và số tiền còn phải trả

Gọi `POST /api/v1/admin/bookings/42/payouts` khi đủ năm điều kiện sau trong cùng giao dịch.

1. Đối soát đơn ở `FINALIZED`.
2. Mọi khiếu nại của đơn đã ra khỏi `OPEN` và `IN_REVIEW`.
3. Mọi phiếu chi cũ của đơn đã ra khỏi `PENDING` và `UNKNOWN`.
4. `providerDueVnd > 0`, đồng thời phần còn phải trả sau khi trừ tổng `settledAmountVnd` của các phiếu `SUCCEEDED` vẫn dương.
5. Hồ sơ ngân hàng UC44 đang `VERIFIED`, có mã ngân hàng, số tài khoản mã hóa giải mã được và tên chủ tài khoản.

Phiếu mới có `amountVnd` bằng toàn bộ phần còn phải trả. Số tiền này được tính vào mục đang chuyển của UC23 và UC32. Từ lần lập phiếu đầu tiên, UC47 chặn thu hồi bản chốt đối soát, kể cả khi phiếu chuyển sang `FAILED`.

Ví dụ response **201** của đơn đã thu đủ 1.000.000đ, với phần NCC được hưởng là 800.000đ. Bộ ba ngân hàng, STK và tên chủ tài khoản được chụp tại thời điểm lập phiếu. Các lần xem lại và xác nhận đều dùng bản chụp này, kể cả khi NCC cập nhật hồ sơ ngân hàng.

```json
{
  "success": true,
  "message": "Đã duyệt và lập lệnh chi trả cho Nhà cung cấp",
  "data": {
    "id": 75,
    "bookingId": 42,
    "bookingCode": "BK-0042",
    "providerId": 5,
    "providerBusinessName": "Điện lạnh An",
    "providerEmail": "an@example.com",
    "merchantTransferReference": "PO-42-1797148800-3af102",
    "transferChannelKey": "MANUAL_BANK_TRANSFER",
    "externalTransferReference": null,
    "reconciliationKey": null,
    "bankCodeSnapshot": "VCB",
    "accountNumberSnapshot": "0123456789",
    "maskedAccountNumberSnapshot": "******6789",
    "accountHolderNameSnapshot": "NGUYEN VAN AN",
    "amountVnd": 800000,
    "settledAmountVnd": null,
    "processingFeeVnd": null,
    "status": "PENDING",
    "approvedByAdminId": 3,
    "approvedAt": "2026-12-13T08:00:00Z",
    "requestedAt": "2026-12-13T08:00:00Z",
    "verifiedByAdminId": null,
    "settledAt": null,
    "receiptUrl": null,
    "failureReason": null
  },
  "timestamp": "2026-12-13T08:00:00Z"
}
```

## Ghi nhận kết quả chuyển khoản

**Đã chuyển thành công.** Gọi `POST /api/v1/admin/payouts/75/confirm-succeeded` cho phiếu `PENDING` hoặc `UNKNOWN` sau khi đã có mã giao dịch ngân hàng.

```json
{
  "externalTransferReference": "VCB-20261213-0088",
  "receiptUrl": "https://bank.example/receipts/0088",
  "processingFeeVnd": 5500
}
```

Mã giao dịch bắt buộc, dài 3–150 ký tự sau khi bỏ khoảng trắng hai đầu, nằm trên một dòng. Hai trường còn lại tùy chọn. URL chứng từ dài tối đa 1.000 ký tự, bắt đầu bằng `http://` hoặc `https://` và không có khoảng trắng bên trong. Để trống URL thì giá trị lưu là `null`. Phí là số nguyên từ 0 trở lên. API từ chối mã giao dịch hoặc URL có chứa STK nhận tiền.

Response **200** có cùng cấu trúc chi tiết như khi lập phiếu. Các trường ghi nhận kết quả trong `data` có giá trị như sau.

```json
{
  "status": "SUCCEEDED",
  "settledAmountVnd": 800000,
  "processingFeeVnd": 5500,
  "externalTransferReference": "VCB-20261213-0088",
  "reconciliationKey": "MANUAL_BANK_TRANSFER:VCB-20261213-0088",
  "receiptUrl": "https://bank.example/receipts/0088",
  "verifiedByAdminId": 3,
  "settledAt": "2026-12-13T08:05:00Z"
}
```

NCC nhận đủ 800.000đ và sàn chịu riêng 5.500đ phí theo MD08. UC23 và UC32 cập nhật số đang chuyển về 0, số đã chi lên 800.000đ. Báo cáo giao dịch và CSV UC34 có một dòng `PAYOUT` trị giá 800.000đ.

Nếu mất kết nối sau khi gửi xác nhận, gửi lại cùng mã giao dịch cho cùng phiếu. API trả lại chứng từ hiện có, giữ nguyên phí, thời điểm, lịch sử đơn và nhật ký. Dùng mã khác cho phiếu đã xác nhận, hoặc dùng lại mã cho phiếu khác trên cùng kênh, trả 409.

**Chuyển thất bại hoặc hủy trước khi gửi.** Gọi `POST /api/v1/admin/payouts/75/mark-failed` cho phiếu còn `PENDING` hoặc `UNKNOWN`.

```json
{ "reason": "Ngân hàng từ chối chuyển đến tài khoản 0123456789." }
```

Response **200** trả chi tiết phiếu, trong đó `status = FAILED`, `settledAmountVnd = null`, `settledAt = null` và `failureReason = "Ngân hàng từ chối chuyển đến tài khoản ******6789."`. Lý do bắt buộc, dài 5–500 ký tự sau khi cắt khoảng trắng, tối đa 500 ký tự đầu vào. Nhật ký lưu lý do đã che STK. Nghĩa vụ còn phải trả của đơn vẫn giữ nguyên. Khi đã kiểm tra lại thông tin ngân hàng, admin lập phiếu mới cho lần thử tiếp theo.

## Tra cứu danh sách và chứng từ

Cả hai danh sách nhận `status` tùy chọn (`PENDING`, `UNKNOWN`, `SUCCEEDED`, `FAILED`), `page` từ 0 (mặc định 0), `size` từ 1 đến 50 (mặc định 20). Phiếu mới nhất đứng trước, theo `requestedAt` giảm dần, sau đó theo `id` giảm dần.

- **Admin** có thể kết hợp `providerId`, `bookingId` và `keyword`. Từ khóa tìm một phần mã đơn, mã phiếu, mã giao dịch ngân hàng, tên kinh doanh hoặc email NCC, không phân biệt hoa thường. Ví dụ `GET /api/v1/admin/payouts?providerId=5&bookingId=42&status=SUCCEEDED&keyword=vcb`. Mỗi phần tử có cùng bộ trường với chi tiết, riêng `accountNumberSnapshot` luôn bằng `null`. Khi cần STK để chuyển, mở `GET /api/v1/admin/payouts/75`.
- **NCC** gọi `GET /api/v1/provider/payouts?status=SUCCEEDED`. Backend lấy NCC từ JWT. Ví dụ response dưới đây thể hiện toàn bộ các trường NCC nhận được.

```json
{
  "success": true,
  "message": "Thao tác thành công",
  "data": {
    "items": [{
      "id": 75,
      "bookingId": 42,
      "bookingCode": "BK-0042",
      "serviceTitle": "Vệ sinh máy lạnh",
      "merchantTransferReference": "PO-42-1797148800-3af102",
      "externalTransferReference": "VCB-20261213-0088",
      "bankCodeSnapshot": "VCB",
      "maskedAccountNumberSnapshot": "******6789",
      "accountHolderNameSnapshot": "NGUYEN VAN AN",
      "amountVnd": 800000,
      "settledAmountVnd": 800000,
      "status": "SUCCEEDED",
      "requestedAt": "2026-12-13T08:00:00Z",
      "settledAt": "2026-12-13T08:05:00Z",
      "receiptUrl": "https://bank.example/receipts/0088"
    }],
    "page": 0,
    "size": 20,
    "totalElements": 1,
    "totalPages": 1
  },
  "timestamp": "2026-12-13T08:06:00Z"
}
```

## Mã lỗi

| HTTP | `code` | Cách xử lý |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Kiểm tra `fieldErrors`, kiểu ID, giá trị trạng thái, trường bắt buộc, độ dài và phí âm. |
| 400 | `BUSINESS_ERROR` | Kiểm tra phân trang, mã giao dịch, URL, STK dán vào chứng từ hoặc lý do quá ngắn sau khi cắt khoảng trắng. |
| 400 | `BAD_REQUEST` | Kiểm tra cú pháp và kiểu dữ liệu trong JSON. |
| 401 | `AUTHENTICATION_REQUIRED` | Đăng nhập và gửi access JWT hợp lệ. |
| 403 | `ACCESS_DENIED`, `CSRF_INVALID` | Kiểm tra vai trò, trạng thái tài khoản, yêu cầu đổi mật khẩu NCC và cặp cookie/header CSRF. |
| 404 | `NOT_FOUND` | Kiểm tra ID đơn, phiếu chi hoặc hồ sơ NCC. |
| 409 | `DATA_CONFLICT` | Đọc thông báo, tải lại đơn/phiếu để đối chiếu điều kiện lập lệnh, trạng thái hoặc mã giao dịch đã dùng. |

Ví dụ khi mã giao dịch đã thuộc về phiếu khác.

```json
{
  "code": "DATA_CONFLICT",
  "message": "Mã giao dịch chuyển khoản này đã được sử dụng cho một lệnh chi trả khác.",
  "fieldErrors": {}
}
```
