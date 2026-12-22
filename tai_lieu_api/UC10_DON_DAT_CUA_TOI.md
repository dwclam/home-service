# UC10 — Đơn đặt của tôi

`GET /api/v1/customer/bookings/agenda` · Khách hàng đã đăng nhập · Chỉ đọc

API dùng cho màn hình theo ngày hẹn. API danh sách `GET /api/v1/customer/bookings` và chi tiết `GET /api/v1/customer/bookings/{bookingId}` giữ nguyên.

| Tham số | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `view` | `ALL` | `ALL` tất cả, `UPCOMING` sắp tới, `ENDED` đã kết thúc, `DUE` cần thanh toán |
| `status` | Bỏ trống | Lọc thêm theo một trạng thái đơn |
| `keyword` | Bỏ trống | Tìm theo mã đơn, tên dịch vụ, đối tác hoặc địa chỉ, tối đa 200 ký tự |
| `page` | 0 | Chỉ số trang, bắt đầu từ 0 |
| `size` | 5 | Số đơn mỗi trang, từ 1 đến 100 |

## Dữ liệu trả về trong `data`

- `bookings` gồm `items`, `page`, `size`, `totalElements`, `totalPages`. Mỗi đơn có cùng cấu trúc với API danh sách cũ. Ngày hẹn gần đây nhất đứng trước, riêng `UPCOMING` ưu tiên lịch sắp đến. Trong một ngày, giờ sớm đứng trước theo múi giờ Việt Nam.
- `paymentsDue` gồm các khoản cần trả trên toàn tài khoản, độc lập với trang và bộ lọc. Mỗi khoản có `bookingId`, `bookingCode`, `status`, `amountVnd` và `dueAt`.
- `serverTime` là thời gian máy chủ dùng để kiểm tra hạn. Các mốc thời gian có định dạng ISO 8601.

## Cảnh báo trên giao diện

- `PENDING_DEPOSIT` chỉ hiện khoản cọc còn hạn. Hết hạn thì ngừng cho đặt cọc.
- `COMPLETED` còn nợ và `dueAt < serverTime` thì cảnh báo tạm ngừng đặt lịch mới. Điều hướng đến `/customer/bookings/{bookingId}#balance` để thanh toán.
- Chỉ giao dịch `BALANCE` có `SUCCEEDED` và `APPLIED` mới xóa khoản nợ khỏi danh sách. Backend vẫn kiểm tra MD09 khi tạo đơn.
