# Nestify — UC47 · Lập và chốt đối soát đơn hàng

## 1. Luồng dành cho quản trị viên

Từ chi tiết đơn, admin mở bảng đối soát để so sánh số đã lưu với số tính từ các giao dịch hiện tại. Khi `canFinalize = true`, admin có thể chốt phần phí nền tảng và phần phải trả NCC. Thu nhập NCC và dashboard ghi nhận các số này theo `settledAt`.

| Method | Đường dẫn sau `/api/v1/admin/bookings/{bookingId}` | Kết quả |
| --- | --- | --- |
| GET | `/settlement` | Xem số liệu và tất cả lý do đang chặn chốt. GET chỉ đọc. |
| POST | `/finalize-settlement` | Chốt từ `DRAFT` sang `FINALIZED`. Đơn đang chờ NCC hoặc chờ cọc đã quá hạn được xét hết hạn ngay dưới khóa. |
| POST | `/reopen-settlement` | Thu hồi bản chốt về `DRAFT` để đối soát lại, nếu đơn chưa phát sinh lần chi trả nào. |

Cả ba route hỗ trợ alias `/api/admin/bookings/{bookingId}`. Gửi access JWT của admin đang hoạt động qua `Authorization: Bearer <accessJwt>`. Với hai POST, gọi `GET /api/auth/csrf` rồi gửi cookie cùng header có tên `headerName` và giá trị `token` lấy từ JSON. Cả ba API trả HTTP 200 khi thành công và có `Cache-Control: no-store`.

## 2. Số tiền và điều kiện chốt

Các số tiền là số nguyên VND. Thực thu là tổng `receivedAmountVnd` của giao dịch thu `SUCCEEDED`. Thực hoàn là tổng `settledAmountVnd` của lệnh hoàn `SUCCEEDED` trên đơn.

```text
Ròng = Thực thu − Thực hoàn
Phí Nestify = ROUND_HALF_UP(Ròng × platformFeePercent / 100)
Phải trả NCC = Ròng − Phí Nestify
```

Backend lấy tỷ lệ phí đã lưu trên đơn, mặc định 20% khi thiếu. Phí được làm tròn một lần trên tổng ròng. Ví dụ đơn đã thu cọc 300.000đ và hoàn 150.000đ thì còn 150.000đ, trong đó Nestify hưởng 30.000đ và NCC hưởng 120.000đ. Đơn đủ điều kiện có số ròng bằng 0 vẫn chốt được. Khoản thu trùng đã hoàn đủ làm tăng cả thực thu và thực hoàn cùng một số tiền.

| Điều kiện để chốt | Việc admin cần kiểm tra khi bị chặn |
| --- | --- |
| Đối soát ở `DRAFT` | Với `ON_HOLD` chưa từng chốt, dùng chức năng `release-settlement` của UC31. Nếu đã từng chốt, xem điều kiện thu hồi ở mục 4. |
| Dịch vụ đã kết thúc | Trạng thái đơn phải là `COMPLETED`, `CANCELLED`, `REJECTED` hoặc `EXPIRED`. |
| Đơn `COMPLETED` đã thu đủ hợp đồng | Có cả `DEPOSIT` và `BALANCE` thành công, phân bổ `APPLIED`. Tổng tiền thực nhận của các khoản áp dụng phải bằng giá trị đơn. |
| Mọi giao dịch thu đã rõ kết quả và nghĩa vụ hoàn | Xử lý các khoản `CREATED`, `PENDING`, `UNKNOWN` và khoản thu có phân bổ hoặc nghĩa vụ hoàn chưa xác định. |
| Đã hoàn đúng và đủ | Xử lý lệnh hoàn `PENDING`/`UNKNOWN`, nghĩa vụ còn thiếu hoặc số thực hoàn vượt nghĩa vụ hay thực thu. Nếu tổng toàn đơn đã khớp nhưng hoàn nhầm giao dịch, `blockingReasons` chỉ ra khoản thu được hoàn quá mức. |
| Khiếu nại liên quan đã kết thúc | Xử lý các khiếu nại `OPEN` và `IN_REVIEW` của đơn. |

## 3. Xem và chốt

Ví dụ response sau `GET /api/v1/admin/bookings/42/settlement` cho đơn hoàn thành đã thu đủ 1.000.000đ.

```json
{
  "success": true,
  "message": "Thao tác thành công",
  "data": {
    "bookingId": 42,
    "bookingCode": "BK-0042",
    "bookingStatus": "COMPLETED",
    "settlementStatus": "DRAFT",
    "totalAmountVnd": 1000000,
    "platformFeePercent": 20,
    "grossCollectedVnd": null,
    "refundedVnd": null,
    "netRetainedVnd": null,
    "platformFeeVnd": null,
    "providerDueVnd": null,
    "computedGrossCollectedVnd": 1000000,
    "computedRefundedVnd": 0,
    "computedTotalRefundDueVnd": 0,
    "computedRemainingRefundVnd": 0,
    "computedNetRetainedVnd": 1000000,
    "computedPlatformFeeVnd": 200000,
    "computedProviderDueVnd": 800000,
    "unresolvedComplaintCount": 0,
    "hasPayout": false,
    "canFinalize": true,
    "canReopen": false,
    "blockingReasons": [],
    "settlementNote": null,
    "settledAt": null,
    "settledByAdminId": null
  },
  "timestamp": "2026-12-12T10:00:00Z"
}
```

Các trường `computed*` phản ánh giao dịch nguồn hiện tại. Năm trường tiền còn lại là giá trị trên đơn, trong đó `refundedVnd` có thể đã được UC50 cập nhật cả khi còn nháp. Nghĩa vụ hoàn chưa rõ cho `computedTotalRefundDueVnd` và `computedRemainingRefundVnd` bằng `null`. Nếu thực hoàn vượt thực thu, số ròng tạm tính thể hiện khoản âm và hai phần chia tạm tính bằng `null`.

**POST** `/api/v1/admin/bookings/42/finalize-settlement` nhận body rỗng, `{}` hoặc ghi chú tối đa 500 ký tự.

```json
{ "note": "Đã đối chiếu cọc và khoản thanh toán còn lại." }
```

Response có cùng cấu trúc với GET. Trong ví dụ trên, sau khi chốt, `settlementStatus = FINALIZED`, `platformFeeVnd = 200000`, `providerDueVnd = 800000`, kèm thời điểm và ID admin chốt. Gọi lại trên đơn đã chốt trả 200 với bản chốt cũ, giữ nguyên ghi chú, mốc chốt và số bản ghi kiểm toán.

## 4. Thu hồi bản chốt

**POST** `/api/v1/admin/bookings/42/reopen-settlement` yêu cầu lý do từ 5 đến 500 ký tự sau khi bỏ khoảng trắng hai đầu, tối đa 500 ký tự đầu vào.

```json
{ "reason": "Đối chiếu lại khoản hoàn theo chứng từ mới." }
```

`canReopen` bật cho `FINALIZED` hoặc `ON_HOLD` có `settledAt` nếu `hasPayout = false`. Một lần chi trả ở bất kỳ trạng thái nào, kể cả thất bại, đều chặn thu hồi. Sau khi thu hồi, response trả `DRAFT`, ghi lý do vào `settlementNote`, xóa mốc chốt, người chốt và bốn số tiền đã chốt. `refundedVnd` giữ tổng thực hoàn hiện tại, bằng 0 khi chưa hoàn. Muốn chốt lại, admin kiểm tra các lý do trong `blockingReasons`.

Mỗi lần đổi trạng thái thành công ghi một sự kiện `FINALIZE_SETTLEMENT` hoặc `REOPEN_SETTLEMENT` vào cả lịch sử đơn và nhật ký admin của `BOOKING` trong cùng giao dịch. Nhật ký có đủ chín giá trị trước/sau để đối chiếu lại bản chốt cũ trên màn chi tiết đơn UC31.

## 5. Mã lỗi

Ví dụ chốt khi còn nợ hoàn tiền.

```json
{
  "code": "DATA_CONFLICT",
  "message": "Chưa đủ điều kiện chốt đối soát: Đơn còn nghĩa vụ hoàn tiền cho khách chưa hoàn tất (150000 VND).",
  "fieldErrors": {}
}
```

| HTTP | `code` | Cách xử lý |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR`, `BAD_REQUEST`, `BUSINESS_ERROR` | Kiểm tra ID dạng số, JSON, độ dài ghi chú và lý do thu hồi sau khi cắt khoảng trắng. |
| 401 | `AUTHENTICATION_REQUIRED` | Kiểm tra access JWT. |
| 403 | `ACCESS_DENIED`, `CSRF_INVALID` | Kiểm tra quyền admin, trạng thái tài khoản và cookie/header CSRF cho POST. |
| 404 | `NOT_FOUND` | Kiểm tra ID và sự tồn tại của đơn. |
| 409 | `DATA_CONFLICT` | Tải lại GET để xem toàn bộ lý do chặn chốt, trạng thái bản chốt và việc đã phát sinh chi trả. |
