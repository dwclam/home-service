# Nestify — UC44 · Quản lý và xác minh tài khoản nhận tiền của nhà cung cấp

**Phiên bản 1.0 · Cập nhật 12/12/2026**

## 1. Luồng thao tác

1. Nhà cung cấp (NCC) mở thông tin nhận tiền. Hồ sơ mới có trạng thái `NOT_PROVIDED`. Sau khi NCC khai báo ngân hàng, trạng thái chuyển sang `PENDING`.
2. Admin lọc danh sách `PENDING`, mở chi tiết để đối chiếu STK và tên chủ tài khoản với thông tin ngân hàng, rồi bấm xác minh. Kết quả `VERIFIED` có ID admin và thời điểm xác minh.
3. Khi NCC đổi một trong ba thông tin ngân hàng hoặc admin gỡ xác minh, hồ sơ trở về `PENDING` và hai trường xác minh được xóa. NCC lưu lại cùng thông tin sau chuẩn hóa sẽ giữ mốc xác minh cũ.

## 2. Đường dẫn và xác thực

Base URL local là `http://localhost:8080`. Cả sáu API đều có alias bỏ đoạn `/v1`. Mọi request gửi `Authorization: Bearer <accessJwt>`. Backend kiểm tra tài khoản trong DB ở mỗi thao tác. NCC cần tài khoản đang hoạt động và đã đổi mật khẩu tạm. Admin cần quyền `ADMIN` đang hoạt động.

| Vai trò | Method | Đường dẫn | Response `data` |
| --- | --- | --- | --- |
| NCC | GET | `/api/v1/provider/bank-account` | Thông tin nhận tiền của chính NCC, STK đã che |
| NCC | PUT | `/api/v1/provider/bank-account` | Thông tin sau khi lưu, STK đã che |
| Admin | GET | `/api/v1/admin/provider-bank-accounts` | Trang hồ sơ với STK đã che |
| Admin | GET | `/api/v1/admin/provider-bank-accounts/{providerId}` | Chi tiết có STK đầy đủ nếu đã khai báo |
| Admin | POST | `/api/v1/admin/provider-bank-accounts/{providerId}/verify` | Chi tiết sau khi xác minh |
| Admin | POST | `/api/v1/admin/provider-bank-accounts/{providerId}/unverify` | Chi tiết sau khi gỡ xác minh |

Hai POST admin yêu cầu CSRF. FE gọi `GET /api/auth/csrf` với `credentials: 'include'`, sau đó gửi cookie cùng header có tên `headerName` và giá trị `token` lấy từ JSON. PUT của NCC dùng Bearer. Cả sáu API trả HTTP 200 khi thành công, có `Cache-Control: no-store` và dùng thời gian ISO-8601.

## 3. NCC xem và khai báo ngân hàng

**PUT** `/api/v1/provider/bank-account`

```json
{
  "bankCode": " VCB ",
  "accountNumber": " 0987 654 321 ",
  "accountHolderName": "Nguyễn Văn Đạt"
}
```

| Trường bắt buộc | Quy tắc |
| --- | --- |
| `bankCode` | Tối đa 50 ký tự đầu vào. Sau khi bỏ khoảng trắng hai đầu, dài 2–50 ký tự, giữ nguyên hoa/thường và viết trên một dòng. |
| `accountNumber` | Gửi chuỗi để giữ số 0 đầu, tối đa 40 ký tự đầu vào. Sau khi bỏ mọi khoảng trắng và chuyển in hoa, phải có 6–30 ký tự A–Z hoặc 0–9. |
| `accountHolderName` | Tối đa 200 ký tự đầu vào. Backend bỏ dấu tiếng Việt, chuyển Đ/đ thành D, gộp khoảng trắng và chuyển in hoa. Kết quả dài 2–200 ký tự, gồm A–Z và khoảng trắng. |

Mã ngân hàng và tên chủ tài khoản phải tách riêng khỏi STK. Backend kiểm tra cả trường hợp dán STK có khoảng trắng vào một trong hai trường.

**Response 200**

```json
{
  "success": true,
  "message": "Đã cập nhật tài khoản ngân hàng nhận tiền",
  "data": {
    "providerId": 42,
    "bankCode": "VCB",
    "maskedAccountNumber": "******4321",
    "accountHolderName": "NGUYEN VAN DAT",
    "bankVerificationStatus": "PENDING",
    "bankVerifiedAt": null,
    "updatedAt": "2026-12-12T08:00:00Z"
  },
  "timestamp": "2026-12-12T08:00:00Z"
}
```

GET trả cùng cấu trúc `data`. Với `NOT_PROVIDED`, các giá trị `bankCode`, `maskedAccountNumber`, `accountHolderName` và `bankVerifiedAt` đều là `null`. DTO của NCC chỉ cung cấp `maskedAccountNumber`. Khi sửa, FE gửi lại đầy đủ ba trường, gồm STK thật do NCC nhập.

## 4. Admin tra cứu danh sách và chi tiết

**GET** `/api/v1/admin/provider-bank-accounts?status=PENDING&keyword=vcb&page=0&size=20`

| Tham số | Quy tắc |
| --- | --- |
| `status` | Tùy chọn. Nhận `NOT_PROVIDED`, `PENDING` hoặc `VERIFIED`. |
| `keyword` | Tùy chọn. Tìm chuỗi con trong tên cơ sở, email, tên đại diện hoặc mã ngân hàng, không phân biệt hoa thường. Các ký tự `%`, `_` và `\` được tìm theo nghĩa đen. |
| `page`, `size` | Mặc định 0 và 20. `page >= 0`, `size` từ 1 đến 50. Sắp xếp theo `updatedAt` giảm dần, sau đó `providerId` giảm dần. |

Ví dụ `data` của danh sách sau khi áp dụng cả hai bộ lọc.

```json
{
  "items": [{
    "providerId": 42,
    "businessName": "Điện lạnh An Tâm",
    "displayName": "Nguyễn Văn Đạt",
    "email": "dat@example.test",
    "accountStatus": "ACTIVE",
    "bankCode": "VCB",
    "accountNumber": null,
    "maskedAccountNumber": "******4321",
    "accountHolderName": "NGUYEN VAN DAT",
    "bankVerificationStatus": "PENDING",
    "bankVerifiedAt": null,
    "bankVerifiedByAdminId": null,
    "updatedAt": "2026-12-12T08:00:00Z"
  }],
  "page": 0,
  "size": 20,
  "totalElements": 1,
  "totalPages": 1
}
```

**GET** `/api/v1/admin/provider-bank-accounts/42` trả một object với các trường như một phần tử danh sách. Trong ví dụ trên, chi tiết trả `"accountNumber": "0987654321"`. Khi chưa khai báo, trường này là `null`.

## 5. Admin xác minh và gỡ xác minh

**POST** `/api/v1/admin/provider-bank-accounts/42/verify` gửi body rỗng. Backend khóa dòng hồ sơ, xác minh bộ thông tin đang lưu và trả chi tiết với `bankVerificationStatus = VERIFIED`, `bankVerifiedByAdminId` và `bankVerifiedAt`. Gọi lại khi đã xác minh giữ nguyên admin, thời điểm và số bản ghi audit. API áp dụng cho dữ liệu tại thời điểm lấy khóa. Nếu NCC đã sửa sau khi admin mở màn chi tiết, POST có thể xác minh bộ thông tin mới.

**POST** `/api/v1/admin/provider-bank-accounts/42/unverify`

```json
{ "reason": "Tên người nhận trên ngân hàng chưa khớp với hồ sơ." }
```

Lý do bắt buộc, dài 5–500 ký tự sau khi bỏ khoảng trắng hai đầu, tối đa 500 ký tự đầu vào. Kết quả trả chi tiết với `bankVerificationStatus = PENDING`, `bankVerifiedAt = null` và `bankVerifiedByAdminId = null`. Backend ghi lý do và thay STK của hồ sơ bằng dạng đã che nếu admin dán STK vào lý do. Cả hai thao tác lưu thay đổi trạng thái và audit trong cùng giao dịch.

## 6. Mã lỗi cho FE

Ví dụ khi admin xác minh hồ sơ chưa khai báo.

```json
{
  "code": "DATA_CONFLICT",
  "message": "Nhà cung cấp chưa khai báo thông tin tài khoản ngân hàng.",
  "fieldErrors": {}
}
```

| HTTP | `code` | Khi nào xảy ra |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Thiếu trường, vượt độ dài đầu vào, sai kiểu ID, kiểu phân trang hoặc giá trị enum. Xem `fieldErrors`. |
| 400 | `BUSINESS_ERROR` | Dữ liệu ngân hàng sai sau chuẩn hóa, STK xuất hiện trong mã ngân hàng/tên chủ TK, lý do quá ngắn sau khi cắt khoảng trắng, hoặc giới hạn phân trang sai. |
| 400 | `BAD_REQUEST` | Thiếu body bắt buộc hoặc JSON sai cú pháp. |
| 401 | `AUTHENTICATION_REQUIRED` | Thiếu hoặc sai access JWT. |
| 403 | `ACCESS_DENIED`, `CSRF_INVALID` | Kiểm tra vai trò, trạng thái tài khoản, yêu cầu đổi mật khẩu lần đầu hoặc cookie/header CSRF của admin. |
| 404 | `NOT_FOUND` | Không tìm thấy hồ sơ NCC. |
| 409 | `DATA_CONFLICT` | Xác minh khi chưa đủ thông tin, hoặc gỡ khi trạng thái khác `VERIFIED`. Tải lại chi tiết để hiển thị trạng thái hiện tại. |
