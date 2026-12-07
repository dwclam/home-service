# Nestify — Bàn Giao Tuần 5, Kiểm Thử & Hướng Dẫn Trình Bày (Minh — FE2)

**Ngày cập nhật:** 06/12/2026  
**Người phụ trách:** Minh (FE2 — Khu vực Nhà cung cấp & Quản trị vận hành)  
**Đối chiếu kế hoạch:** [Kế hoạch triển khai 5 tuần](ke-hoach-trien-khai-5-tuan.md), [Phân công nhóm](phan-cong-nhom.md), [Quy tắc UI Component](FE-component-guidelines.md).

---

## 1. Tổng Hợp Phạm Vi Đã Hoàn Thành & Tích Hợp API Thật

### 1.1. Khu vực Nhà cung cấp (`/provider/*`)

| Use Case | Màn hình & Route | Endpoint Backend đã nối | Trạng thái |
| :--- | :--- | :--- | :--- |
| **UC18** — Hồ sơ công khai NCC | `/provider/profile` ([ProviderProfilePage.jsx](../frontend/src/pages/provider/ProviderProfilePage.jsx)) | `GET/PUT /api/provider/profile` | Hoàn thành |
| **UC19** — Quản lý dịch vụ & ảnh | `/provider/services` ([ProviderServicesPage.jsx](../frontend/src/pages/provider/ProviderServicesPage.jsx)) | `GET/POST/PUT /api/provider/services`, `PATCH /publish`, `PATCH /archive`, `GET/POST/DELETE/PUT /api/v1/provider/services/{id}/images` | Hoàn thành *(đã sửa đồng bộ ảnh qua `ProviderServiceImageController`)* |
| **UC20** — Quản lý lịch rảnh | `/provider/availability` ([ProviderAvailabilityPage.jsx](../frontend/src/pages/provider/ProviderAvailabilityPage.jsx)) | `GET/POST/POST batch/PUT/DELETE /api/v1/provider/availability` | Hoàn thành |
| **UC40, UC21, UC22, UC41** — Vòng đời đơn NCC | `/provider/bookings` ([ProviderBookingsPage.jsx](../frontend/src/pages/provider/ProviderBookingsPage.jsx)) | `GET /api/v1/provider/bookings`, `GET /{id}`, `POST /accept`, `POST /reject`, `POST /cancel`, `POST /start`, `POST /complete` | Hoàn thành |
| **UC25** — NCC xem đánh giá | `/provider/reviews` ([ProviderReviewsPage.jsx](../frontend/src/pages/provider/ProviderReviewsPage.jsx)) | `GET /api/v1/provider/reviews`, `GET /api/v1/provider/reviews/summary` | Hoàn thành |
| **UC24** — NCC chat với khách | `/provider/messages` ([ProviderChatPage.jsx](../frontend/src/pages/provider/ProviderChatPage.jsx)) | `POST /api/v1/provider/conversations`, `GET /conversations`, `GET /{id}`, `GET/POST /{id}/messages`, `POST /{id}/read` | Hoàn thành |

### 1.2. Khu vực Quản trị vận hành (`/admin/*`)

| Use Case | Màn hình & Route | Endpoint Backend đã nối | Trạng thái |
| :--- | :--- | :--- | :--- |
| **UC32** — Dashboard tổng quan | `/admin/dashboard` ([AdminDashboardPage.jsx](../frontend/src/pages/admin/AdminDashboardPage.jsx)) | `GET /api/v1/admin/dashboard?from=&to=` | Hoàn thành |
| **UC31 & UC51** — Quản lý, can thiệp đơn & quét quá hạn | `/admin/bookings`, `/admin/bookings/:bookingId` ([AdminBookingsPage.jsx](../frontend/src/pages/admin/AdminBookingsPage.jsx), [AdminBookingDetailPage.jsx](../frontend/src/pages/admin/AdminBookingDetailPage.jsx)) | `GET /api/v1/admin/bookings`, `GET /{id}`, `POST /{id}/cancel`, `POST /{id}/hold-settlement`, `POST /{id}/release-settlement`, `POST /expire-overdue` | Hoàn thành |
| **UC33** — Xử lý khiếu nại & chat hỗ trợ | `/admin/complaints`, `/admin/complaints/:complaintId` ([AdminComplaintsPage.jsx](../frontend/src/pages/admin/AdminComplaintsPage.jsx), [AdminComplaintDetailPage.jsx](../frontend/src/pages/admin/AdminComplaintDetailPage.jsx)) | `GET /api/v1/admin/complaints`, `GET /{id}`, `POST /{id}/assign`, `POST /{id}/resolve`, `POST /{id}/reject`, `GET/POST /{id}/messages` | Hoàn thành |
| **UC34** — Báo cáo & xuất CSV | `/admin/reports` ([AdminReportsPage.jsx](../frontend/src/pages/admin/AdminReportsPage.jsx)) | `GET /api/v1/admin/reports/completed-bookings`, `GET /completed-bookings/export`, `GET /money-transactions`, `GET /money-transactions/export` | Hoàn thành |

### 1.3. Phần hỗ trợ phía Khách hàng đã nối khớp
- **UC10 / UC11:** `/customer/bookings` và `/customer/bookings/:bookingId` nối `GET /api/v1/customer/bookings`, hiển thị `paymentSummary`, lịch sử trạng thái và hủy đơn.
- **UC39:** `/customer/complaints` và `/customer/complaints/:complaintId` tạo yêu cầu hỗ trợ, theo dõi trạng thái và trao đổi chat với Admin.

### 1.4. Phạm vi chưa có Backend (ghi rõ khi bảo vệ)
- **UC44, UC46, UC47, UC48, UC50, UC23:** Quản lý ngân hàng NCC, đối soát giao dịch cổng, chốt đối soát, duyệt/chi trả NCC, hoàn tiền cổng và thu nhập NCC chưa có API backend trên `main`.
- **UC52:** Kiểm duyệt đánh giá (ẩn/hiện đánh giá phía Admin) chưa merge vào `main`.

---

## 2. Sửa Lỗi Tích Hợp Đợt Tuần 5

1. **Đồng bộ ảnh gói dịch vụ UC19 ([catalog/api.js](../frontend/src/features/catalog/api.js)):** Backend tách quản lý ảnh sang `ProviderServiceImageController` (`POST /images`, `DELETE /images/{id}`, `PUT /images/order`) và bỏ trường `images` trong `CreateServiceRequest`/`UpdateServiceRequest`. Frontend đã tự động đồng bộ thêm/xóa/sắp xếp ảnh qua đúng các endpoint mới khi tạo hoặc sửa dịch vụ.
2. **Tương thích `StandardResponse` (commit `06b5697`):** Tất cả API client trong `features/provider/api.js`, `features/catalog/api.js`, `features/admin/operationsApi.js`, `features/admin/categoryApi.js`, `features/review/providerReviewApi.js`, `features/chat/providerChatApi.js` đều unwrap chuẩn `{ success, message, data, timestamp }`.
3. **Bảo vệ CSRF cho mọi thao tác ghi của Admin:** Toàn bộ request `POST/PUT/PATCH/DELETE` qua `lib/http.js` tự động đính kèm `X-XSRF-TOKEN` từ `/api/auth/csrf` và retry khi gặp `403 CSRF_INVALID`.

---

## 3. Đóng Gói Frontend & Kiểm Tra Build

### 3.1. Chạy cục bộ (Development)
```bash
cd frontend
npm ci
npm run lint
npm run build
```

### 3.2. Đóng gói sản phẩm (Production / Docker + Caddy)
Frontend được đóng gói qua multi-stage build trong [deploy/caddy/Dockerfile](../deploy/caddy/Dockerfile) (Node 22 Alpine → `npm ci` → `VITE_API_URL=/api npm run build` → phục vụ static `/srv` qua Caddy 2 kèm reverse proxy `/api/*` & `/ws*`).

```bash
# Kiểm tra build production
cd frontend && VITE_API_URL=/api npm run build
```

---

## 4. Checklist Kiểm Thử Chéo & Kịch Bản Trình Bày Bảo Vệ (NCC / Admin)

### 4.1. Luồng Nhà cung cấp (Demo 3–4 phút)
1. Đăng nhập tại `/provider/login` → kiểm tra trang tổng quan `/provider`.
2. Vào `/provider/profile` → sửa mô tả/địa chỉ, bấm **Lưu hồ sơ**, tải lại trang xác nhận dữ liệu giữ nguyên.
3. Vào `/provider/services` → tạo mới gói dịch vụ kèm ảnh URL, chuyển sang **Đang công khai** (`PUBLISHED`), kiểm tra ảnh hiển thị đúng thứ tự.
4. Vào `/provider/availability` → mở ca rảnh mới (kiểm tra lỗi trùng khung giờ `409` nếu cố tình mở chồng lên ca đã có đơn).
5. Vào `/provider/bookings`:
   - Tab **Chờ xác nhận**: bấm **Chấp nhận** (hoặc **Từ chối** kèm lý do bắt buộc).
   - Tab **Đã xác nhận**: kiểm tra nút **Hủy đơn** (UC41 — lý do $\ge 5$ ký tự) và nút **Bắt đầu** (chỉ mở khi đến giờ hẹn).
   - Tab **Đang thực hiện**: xác nhận không còn nút tự hủy, bấm **Hoàn thành**.
   - Bấm **Nhắn tin** trên thẻ đơn → chuyển thẳng tới `/provider/messages?bookingId=...`, gửi tin nhắn cho khách (UC24).
6. Vào `/provider/reviews` → kiểm tra điểm trung bình, phân bổ 1–5 sao và lọc theo gói dịch vụ / số sao (UC25).

### 4.2. Luồng Quản trị viên (Demo 3–4 phút)
1. Đăng nhập tại `/admin/login` → vào `/admin/dashboard`:
   - Kiểm tra 6 chỉ số tài chính theo kỳ, bảng 8 trạng thái đơn và 6 chỉ số công nợ hiện tại (UC32).
   - Thử lọc khoảng ngày `Từ ngày` – `Đến ngày`.
2. Vào `/admin/bookings`:
   - Bấm **Quét đơn quá hạn** (UC51) và xem thống kê số đơn chuyển `EXPIRED`.
   - Lọc theo trạng thái / đối soát, mở chi tiết `/admin/bookings/:id` → kiểm tra 360° thông tin, thử **Tạm giữ đối soát** (`ON_HOLD`) / **Mở lại đối soát** (`DRAFT`) hoặc **Can thiệp hủy đơn** kèm lý do $\ge 5$ ký tự và xác nhận bản ghi xuất hiện trong **Nhật ký can thiệp quản trị** (UC31).
3. Vào `/admin/complaints`:
   - Lọc tab **Mới tiếp nhận** → mở chi tiết `/admin/complaints/:id` → bấm **Tiếp nhận xử lý** (`OPEN` → `IN_REVIEW`) → nhắn tin phản hồi khách → bấm **Giải quyết** (hoặc **Từ chối**) kèm kết luận $\ge 5$ ký tự (UC33).
4. Vào `/admin/reports`:
   - Xem tab **Đơn hoàn thành** và **Giao dịch dòng tiền**, đối chiếu tổng hợp khớp với Dashboard → bấm **Xuất CSV** tải tệp mở trên Excel kiểm tra font tiếng Việt UTF-8 BOM (UC34).
