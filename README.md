# Nestify - Nền tảng dịch vụ tại nhà

Dự án gồm giao diện đặt dịch vụ tại nhà và backend cung cấp API. Giao diện hiện được xây dựng từ mẫu trong `docs/test-cnweb.html`; các luồng đăng nhập, đặt lịch và dữ liệu dịch vụ vẫn là bản mẫu, chưa kết nối backend.

## Công nghệ

| Phần | Công nghệ chính |
| --- | --- |
| Frontend | React 19, Vite 8, Tailwind CSS 3, Lucide React |
| Backend | Java 21, Spring Boot 4, Spring Web MVC, Spring Data JPA, Spring Security |
| Cơ sở dữ liệu | PostgreSQL |

## Yêu cầu

- JDK 21.
- Node.js `^20.19.0` hoặc `>=22.12.0` và npm.
- PostgreSQL đang chạy và một database đã được tạo sẵn.

Backend có Maven Wrapper (`backend/mvnw`), nên không cần cài Maven riêng.

## Chạy dự án

### 1. Cấu hình backend

Sao chép `backend/.env.example` thành `backend/.env`, sau đó điền các giá trị:

```properties
DB_URL=jdbc:postgresql://localhost:5432/home_service
DB_USERNAME=postgres
DB_PASSWORD=your_password
SERVER_PORT=8080
```

`DB_URL` phải trỏ đến database PostgreSQL đã tồn tại. Có thể xóa dòng `SERVER_PORT` để dùng cổng mặc định `8080`. File `.env` được Git bỏ qua; không đưa mật khẩu vào mã nguồn.

Dự án dùng được Neon với URL JDBC PostgreSQL có `sslmode=require`; giữ nguyên thông tin Neon đã cấu hình trong `.env`. Các cấu hình mới có mặc định: `FRONTEND_ORIGINS=http://localhost:5173`, `COOKIE_SECURE=false` cho HTTP local, `SHOW_SQL=false`, `FLYWAY_ENABLED=false`. Khi dùng HTTPS, đặt `COOKIE_SECURE=true`.

Hibernate mặc định dùng `ddl-auto: ${DDL_AUTO:update}` để tự tạo bảng còn thiếu và cập nhật cấu trúc theo entity khi khởi động. Profile `dev` dùng `update`, profile `prod` dùng `validate`. Với schema hiện có ở profile `prod`, áp dụng [SQL thêm trạng thái gửi email NCC](backend/src/main/resources/db/manual/add_provider_credentials_email_status.sql) trước khi chạy ADM-04. Flyway hiện tắt. Xem [cấu hình backend và hợp đồng CSRF](docs/backend-config.md) trước khi nối frontend.

Backend đã có luồng đăng ký khách, OTP, đăng nhập bằng JWT access/refresh, làm mới token, xem tài khoản và đăng xuất. Cần hai khóa ký độc lập `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` trong `.env` (sinh mỗi khóa bằng `openssl rand -base64 32`). Đăng ký cần SMTP hoạt động; xem [hướng dẫn chạy và hợp đồng API khách hàng](docs/customer-auth.md).

Backend cũng đã có [đăng ký làm NCC](docs/provider-registration.md): nộp hồ sơ kèm link tài liệu Drive, xác thực/gửi lại OTP và chuyển sang `PENDING_REVIEW`.

Cấp admin nội bộ bằng lệnh chạy riêng `./backend/create-admin.sh`, đọc `ADMIN_EMAIL`/`ADMIN_PASS` từ `backend/.env`. Đăng nhập admin dùng `POST /api/auth/login/admin`. Xem [hướng dẫn cấp admin](docs/admin-provisioning.md) và [hướng dẫn UC27](tai_lieu_api/UC27_DANG_NHAP_ADMIN.md).

Admin có thể xem, duyệt và từ chối hồ sơ NCC. Nếu kết quả email của hồ sơ đã duyệt là `FAILED` hoặc `UNCONFIRMED`, admin có thể cấp lại mật khẩu tạm khi NCC còn phải đổi mật khẩu lần đầu. Xem [hướng dẫn UC28](tai_lieu_api/UC28_DUYET_NCC.md).

NCC đã duyệt đăng nhập tại `POST /api/auth/login/provider` và phải đổi mật khẩu tạm trước khi được cấp access token nghiệp vụ. Refresh, `/me` và logout dùng chung với khách và admin. Xem [UC17](tai_lieu_api/UC17_DANG_NHAP_NCC.md) và [UC42](tai_lieu_api/UC42_DOI_MAT_KHAU_LAN_DAU.md).

Chạy backend từ thư mục `backend`:

```bash
cd backend
./mvnw spring-boot:run
```

Trên Windows, dùng `mvnw.cmd spring-boot:run`. Sau khi ứng dụng khởi động, mở `http://localhost:8080/api/health`; endpoint trả về `status: ok` và `service: home-service`.

### 2. Chạy frontend

Mở terminal khác:

```bash
cd frontend
npm ci
npm run dev
```

Mở URL mà Vite hiển thị trong terminal, thường là `http://localhost:5173/`. Frontend hiện chưa gọi API backend, nên có thể xem giao diện mà không cần khởi động backend.

## Hướng dẫn API thanh toán

| Use case | Hướng dẫn tích hợp và kiểm thử |
| --- | --- |
| UC09 / UC49 | [Thu cọc và xác minh kết quả VNPay](tai_lieu_api/UC09_49_THANH_TOAN_COC_VNPAY.md) |
| UC43 | [Thanh toán phần còn lại 70%](tai_lieu_api/UC43_THANH_TOAN_PHAN_CON_LAI.md) |
| UC45 | [Danh sách lịch sử thanh toán và hoàn tiền của khách](tai_lieu_api/UC45_LICH_SU_THANH_TOAN_HOAN_TIEN.md) |
| UC46 | [Admin theo dõi và đối soát giao dịch cổng](tai_lieu_api/UC46_ADMIN_DOI_SOAT_GIAO_DICH.md) |

## Kiểm tra

```bash
cd frontend
npm run lint
npm run build
```

```bash
cd backend
./mvnw test
```

Test backend dùng profile `test` với H2 trong bộ nhớ, không cần kết nối Neon. Các bài kiểm tra cấu hình bao gồm quyền truy cập, CORS, CSRF, lỗi JSON và hash mật khẩu. Bản build frontend nằm trong `frontend/dist/` và được Git bỏ qua.

## Cấu trúc

```text
backend/                         Spring Boot API và cấu hình PostgreSQL
frontend/src/                    React components, dữ liệu mẫu và CSS
docs/test-cnweb.html             Mẫu giao diện ban đầu
docs/FE-guideline-lite (1).md    Quy định giao diện FE
```

Trang chủ được ghép trong `frontend/src/App.jsx`. Dữ liệu hiển thị mẫu nằm ở `frontend/src/data/home.js`. Backend có `/api/health`, `/api/auth/csrf` và cấu hình bảo mật nền. Backend đã có xác thực JWT khách hàng; các chức năng nghiệp vụ đang là khung và frontend chưa nối API.
