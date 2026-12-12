# Nestify — Tài Liệu Tích Hợp API (Handoff Frontend)

- **Module:** Xác thực tài khoản (Auth)
- **Use Case:** UC04 — Quên và đặt lại mật khẩu
- **Ngày cập nhật:** 12/12/2026
- **Người phụ trách backend:** Thuỷ
- **Base URL:** `/api/auth`

---

## 1. Phạm vi & Quy tắc nghiệp vụ

1. **Đối tượng được hỗ trợ:**
   - Tài khoản **`CUSTOMER`** ở trạng thái `ACTIVE` và đã xác thực email (`email_verified_at != null`).
   - Tài khoản **`PROVIDER`** ở trạng thái `ACTIVE`, đã xác thực email và có `ProviderProfile` thuộc hồ sơ `APPROVED`.
     - Nếu NCC đang có `must_change_password = true` (quên mật khẩu tạm trước lần đăng nhập đầu), khi hoàn tất UC04 đặt mật khẩu mới thành công, backend **tự động tắt `must_change_password = false`** để NCC đăng nhập thẳng bằng mật khẩu mới.
2. **Các đối tượng bị chặn (và không tiết lộ trạng thái):**
   - Tài khoản **`ADMIN`** không được đặt lại mật khẩu qua form công khai.
   - Email chưa đăng ký, tài khoản `PENDING_EMAIL`, tài khoản bị khóa `SUSPENDED`, hoặc hồ sơ NCC chưa được duyệt (`PENDING_EMAIL` / `PENDING_REVIEW` / `REJECTED`).
   - Tuyệt đối không tạo tài khoản mới qua luồng quên mật khẩu.
3. **Yêu cầu CSRF & Header:**
   - Cả 2 endpoint đều công khai (`permitAll`), **không cần Bearer JWT** (nếu FE gửi kèm `Authorization: Bearer ...` cũ/hết hạn, server tự bỏ qua), nhưng **bắt buộc có cookie CSRF + header `X-XSRF-TOKEN`** (lấy trước từ `GET /api/auth/csrf`).
   - Toàn bộ response có `Cache-Control: no-store`.
4. **Quy tắc OTP (giống cấu hình Auth chung):**
   - Mã OTP gồm **6 chữ số** (`[0-9]{6}`), hiệu lực **10 phút** (`app.auth.otp-ttl`).
   - Tối đa **5 lần nhập sai** (`app.auth.otp-max-attempts`); nhập sai lần thứ 5 sẽ vô hiệu mã và trả `429 OTP_ATTEMPTS_EXCEEDED`.
   - Khoảng chờ gửi lại mã là **60 giây** (`app.auth.otp-resend-interval`). Khi gửi mã mới sau 60 giây, mã cũ chưa tiêu thụ sẽ tự động bị vô hiệu.
   - OTP của mục đích khác (`REGISTER_CUSTOMER`, `VERIFY_PROVIDER_APPLICATION`) không thể dùng cho `reset-password`.

---

## 2. Chi tiết các Endpoint

### 2.1. Yêu cầu gửi mã OTP đặt lại mật khẩu

- **Endpoint:** `POST /api/auth/forgot-password`
- **Auth:** Công khai (yêu cầu **CSRF**: cookie `XSRF-TOKEN` + header `X-XSRF-TOKEN`)
- **Headers:**
  - `Content-Type: application/json`
  - `X-XSRF-TOKEN: <token-tu-GET-/api/auth/csrf>`

#### Request Body
```json
{
  "email": "customer@nestify.vn"
}
```

| Trường | Kiểu | Bắt buộc | Quy tắc validation |
| :--- | :--- | :---: | :--- |
| `email` | `string` | Có | Đúng định dạng email, tối đa 254 ký tự. Backend tự `strip()` và chuẩn hóa chữ thường (`lowercase`). |

#### Response thành công — `200 OK`
```json
{
  "message": "Nếu email hợp lệ và thuộc tài khoản đang hoạt động, hệ thống đã gửi mã xác thực đặt lại mật khẩu.",
  "resendAvailableAt": "2026-12-12T08:30:00Z"
}
```

> **Lưu ý chống dò email (Anti-Enumeration):**
> - Backend **luôn trả cùng 1 response `200 OK` trung tính** dù email có tồn tại, không tồn tại, là `ADMIN`, đang `SUSPENDED` hay đang trong thời gian cooldown 60 giây.
> - Trong thời gian cooldown 60 giây của tài khoản hợp lệ, backend không gửi thêm email trùng để chống spam SMTP.
> - FE dùng `resendAvailableAt` (ISO-8601 UTC) để chạy đồng hồ đếm ngược nút **"Gửi lại mã"**.

---

### 2.2. Xác thực OTP & đặt mật khẩu mới

- **Endpoint:** `POST /api/auth/reset-password`
- **Auth:** Công khai (yêu cầu **CSRF**: cookie `XSRF-TOKEN` + header `X-XSRF-TOKEN`)
- **Headers:**
  - `Content-Type: application/json`
  - `X-XSRF-TOKEN: <token-tu-GET-/api/auth/csrf>`

#### Request Body
```json
{
  "email": "customer@nestify.vn",
  "code": "123456",
  "newPassword": "NewStrongPassword123"
}
```

| Trường | Kiểu | Bắt buộc | Quy tắc validation |
| :--- | :--- | :---: | :--- |
| `email` | `string` | Có | Đúng định dạng email, tối đa 254 ký tự (tự chuẩn hóa chữ thường). |
| `code` | `string` | Có | Đúng 6 chữ số (`^[0-9]{6}$`). |
| `newPassword` | `string` | Có | Tối thiểu **8 ký tự**, tối đa **72 ký tự** và tối đa **72 byte UTF-8**; phải khác mật khẩu hiện tại. *(FE tự kiểm tra ô xác nhận mật khẩu trên form, không cần gửi trường confirm lên backend.)* |

#### Response thành công — `200 OK`
```json
{
  "message": "Đặt lại mật khẩu thành công. Vui lòng đăng nhập bằng mật khẩu mới."
}
```

**Hành vi phía Backend khi thành công (nguyên tử trong 1 transaction):**
1. Đánh dấu OTP đã tiêu thụ (`consumed_at = now`) — không thể dùng lại lần 2.
2. Cập nhật `password_hash` mới cho tài khoản; tắt `must_change_password = false` nếu đang bật (NCC).
3. **Thu hồi toàn bộ refresh token cũ** của tài khoản trên mọi thiết bị/trình duyệt.
4. Xóa cookie `NESTIFY_REFRESH` hiện tại (nếu trình duyệt đang giữ) và **xóa CSRF cũ** — FE cần gọi lại `GET /api/auth/csrf` trước khi thực hiện POST đăng nhập kế tiếp.
5. **Không tự đăng nhập** ngay ở endpoint này — FE điều hướng người dùng về đúng trang đăng nhập (`/login` cho Khách hàng hoặc `/provider/login` cho NCC).

---

## 3. Bảng mã lỗi & cách xử lý trên Frontend

Định dạng lỗi chung tuân theo `ApiError` (`{ code, message, fieldErrors }`):

| HTTP | `code` | Áp dụng cho | Ý nghĩa & gợi ý xử lý trên FE |
| :---: | :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR` | Cả 2 API | Sai định dạng email, OTP không đủ 6 chữ số hoặc mật khẩu < 8 / > 72 ký tự. Hiển thị lỗi theo `fieldErrors`. |
| `400` | `PASSWORD_TOO_LONG` | `reset-password` | Mật khẩu chứa ký tự tiếng Việt/Unicode vượt quá 72 byte UTF-8. Yêu cầu người dùng rút gọn mật khẩu. *(Không làm mất OTP.)* |
| `400` | `PASSWORD_UNCHANGED` | `reset-password` | Mật khẩu mới trùng mật khẩu hiện tại. Báo lỗi để người dùng nhập mật khẩu khác. *(OTP vẫn còn hiệu lực, không cần xin mã mới.)* |
| `400` | `OTP_INVALID` | `reset-password` | Mã OTP sai, đã hết hạn (sau 10 phút), đã sử dụng, đã bị mã mới thay thế, hoặc tài khoản không hợp lệ. |
| `403` | `CSRF_INVALID` | Cả 2 API | Thiếu hoặc lệch cookie/header CSRF. Gọi lại `GET /api/auth/csrf` và gửi lại. |
| `429` | `OTP_ATTEMPTS_EXCEEDED` | `reset-password` | Đã nhập sai OTP đủ 5 lần; mã hiện tại bị hủy. Bật nút cho người dùng yêu cầu mã mới (`POST /api/auth/forgot-password`). |
| `429` | `LOGIN_RATE_LIMITED` | Cả 2 API | Vượt giới hạn tần suất theo `email + IP` hoặc `IP`. Đọc header `Retry-After` (giây) để khóa nút gửi tạm thời. |
| `503` | `EMAIL_DELIVERY_FAILED` | `forgot-password` | Máy chủ SMTP tạm thời không gửi được email. Hiển thị thông báo thử lại sau *(mã OTP cũ còn hạn nếu có vẫn giữ nguyên hiệu lực)*. |

---

## 4. Gợi ý luồng tích hợp Frontend

1. **Điểm vào (Entry points):**
   - Đặt link **"Quên mật khẩu?"** tại trang `/login` (Khách hàng) và `/provider/login` (NCC), trỏ đến `/forgot-password` (có thể truyền `state={{ source: 'provider' | 'customer' }}` để sau khi đổi xong điều hướng về đúng cổng login).
   - Không đặt link quên mật khẩu ở `/admin/login`.
2. **Trang `/forgot-password` (2 bước ngay trên cùng màn hình):**
   - **Bước 1 (Nhập Email):**
     - Gọi `POST /api/auth/forgot-password` (dùng sẵn `http.post('/auth/forgot-password', { email })` vì `lib/http.js` đã tự lấy CSRF cho các route `/auth/*`).
     - Nhận `200 OK` → lưu `email` trong state, khởi chạy bộ đếm ngược tới `resendAvailableAt` và chuyển sang Bước 2.
   - **Bước 2 (Nhập OTP + Mật khẩu mới):**
     - Form gồm: `code` (6 chữ số), `newPassword` (8–72 ký tự), `confirmPassword` (validate khớp `newPassword` bằng Zod trên FE).
     - Nút **"Gửi lại mã"**: bị disable cho tới khi hết đếm ngược `resendAvailableAt`; khi bấm gọi lại `POST /api/auth/forgot-password` với cùng `email`.
     - Khi bấm **"Đặt lại mật khẩu"** → gọi `POST /api/auth/reset-password` → nhận `200 OK` thì gọi `clearCsrfToken()`, hiển thị toast thành công và chuyển hướng về `/login` (hoặc `/provider/login`).

---

## 5. Kịch bản kiểm thử nhanh (cURL / Insomnia)

1. Lấy CSRF token:
   ```bash
   curl -i -c cookies.txt https://ngdinhthuy.duckdns.org/api/auth/csrf
   ```
2. Gửi yêu cầu quên mật khẩu (thay `<CSRF_TOKEN>` bằng `token` nhận được ở Bước 1):
   ```bash
   curl -i -b cookies.txt -c cookies.txt \
     -H "Content-Type: application/json" \
     -H "X-XSRF-TOKEN: <CSRF_TOKEN>" \
     -d '{"email":"customer@nestify.vn"}' \
     https://ngdinhthuy.duckdns.org/api/auth/forgot-password
   ```
3. Kiểm tra hộp thư nhận mã OTP 6 chữ số, sau đó gọi đặt lại mật khẩu:
   ```bash
   curl -i -b cookies.txt -c cookies.txt \
     -H "Content-Type: application/json" \
     -H "X-XSRF-TOKEN: <CSRF_TOKEN>" \
     -d '{"email":"customer@nestify.vn","code":"<OTP_6_SO>","newPassword":"NewPassword123!"}' \
     https://ngdinhthuy.duckdns.org/api/auth/reset-password
   ```
4. Xác minh:
   - Đăng nhập bằng mật khẩu cũ → `401 INVALID_CREDENTIALS`.
   - Đăng nhập bằng `NewPassword123!` (sau khi lấy lại CSRF mới) → `200 OK`.
   - Dùng lại OTP cũ → `400 OTP_INVALID`.
   - Gọi `POST /api/auth/refresh` bằng refresh cookie từ trình duyệt đăng nhập trước khi reset → `401 REFRESH_TOKEN_INVALID`.
