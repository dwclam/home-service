# Nestify — Tài Liệu Tích Hợp API (Handoff Frontend)

**Module:** Chat Khách hàng – Nhà cung cấp & Hạ tầng Realtime WebSocket/STOMP (Chat & Messaging)  
**Use Case:** UC13 — Khách hàng nhắn tin trực tiếp với Nhà cung cấp (kèm kênh WebSocket `/ws` dùng chung với Chat Hỗ trợ UC33/UC39)  
**Phiên bản:** 1.0.0  
**Ngày cập nhật:** 04/12/2026  
**Người phụ trách backend:** Nguyễn Đình Thủy  
**Người nhận bàn giao frontend:** TLam *(component & logic chat dùng chung + phía Khách hàng)* · Minh *(tham chiếu chung hạ tầng WebSocket `/ws` cho Chat Hỗ trợ Admin UC33 & Chat NCC UC24)*

---

## Mục lục

1. [Tổng quan](#1-tổng-quan)
2. [Xác thực & phân quyền](#2-xác-thực--phân-quyền)
3. [Quy ước chung](#3-quy-ước-chung)
4. [Danh sách REST API (UC 13)](#4-danh-sách-rest-api-uc-13)
   - [4.1. Mở hoặc lấy cuộc hội thoại với Nhà cung cấp](#41-mở-hoặc-lấy-cuộc-hội-thoại-với-nhà-cung-cấp--post-apiv1customerconversations)
   - [4.2. Lấy danh sách hộp thư chat của Khách hàng](#42-lấy-danh-sách-hộp-thư-chat-của-khách-hàng--get-apiv1customerconversations)
   - [4.3. Xem chi tiết một cuộc hội thoại](#43-xem-chi-tiết-một-cuộc-hội-thoại--get-apiv1customerconversationsid)
   - [4.4. Lấy lịch sử tin nhắn (cursor & polling)](#44-lấy-lịch-sử-tin-nhắn-cursor--polling--get-apiv1customerconversationsidmessages)
   - [4.5. Gửi tin nhắn văn bản tới Nhà cung cấp](#45-gửi-tin-nhắn-văn-bản-tới-nhà-cung-cấp--post-apiv1customerconversationsidmessages)
   - [4.6. Đánh dấu đã đọc tin nhắn trong cuộc hội thoại](#46-đánh-dấu-đã-đọc-tin-nhắn-trong-cuộc-hội-thoại--post-apiv1customerconversationsidread)
5. [Đặc tả WebSocket / STOMP Realtime (`/ws`) — Dùng chung `PROVIDER` & `SUPPORT`](#5-đặc-tả-websocket--stomp-realtime-ws--dùng-chung-provider--support)
   - [5.1. Thông số kết nối & Bảo mật](#51-thông-số-kết-nối--bảo-mật)
   - [5.2. Danh sách User Queue & Hợp đồng Payload](#52-danh-sách-user-queue--hợp-đồng-payload)
   - [5.3. Mẫu code tích hợp Frontend (`@stomp/stompjs`)](#53-mẫu-code-tích-hợp-frontend-stompstompjs)
6. [Luồng nghiệp vụ liên API](#6-luồng-nghiệp-vụ-liên-api)
7. [Data models & Enum](#7-data-models--enum)
8. [Lưu ý tích hợp cho Frontend](#8-lưu-ý-tích-hợp-cho-frontend)
9. [Điểm cần xác nhận](#9-điểm-cần-xác-nhận)
10. [Changelog](#10-changelog)

---

## 1. Tổng quan

### 1.1. Mục đích & Phạm vi
Tài liệu đặc tả trọn bộ **6 REST API phía Khách hàng (`CUSTOMER`)** thuộc **UC 13** và **kênh WebSocket/STOMP realtime `/ws`** dùng chung cho cả hệ thống chat trên Nestify:

- **1 cuộc hội thoại duy nhất cho mỗi cặp `(Khách hàng, Nhà cung cấp)` (`conversations.type = PROVIDER`):**
  - Khách hàng có thể bắt đầu trò chuyện với Nhà cung cấp **ngay từ trang hồ sơ/dịch vụ trước khi đặt đơn** (`bookingId` không bắt buộc) hoặc mở từ trang chi tiết đơn đặt lịch (`bookingId` tùy chọn để backend xác thực đúng cặp).
  - Nếu cặp `(Khách hàng, Nhà cung cấp)` đã có cuộc hội thoại trước đó, lệnh mở hội thoại luôn trả lại đúng phòng chat cũ (`created = false`, không tạo phòng trùng).
  - Mỗi tin nhắn đơn lẻ có thể tùy chọn gắn ngữ cảnh `bookingId` thuộc đúng cặp Khách–NCC đó; backend tự trả kèm `bookingCode` để FE hiển thị thẻ tham chiếu đơn (VD: `BK-202611-104`) ngay trong bong bóng tin nhắn.
- **Tách biệt tuyệt đối giữa `PROVIDER` và `SUPPORT`:**
  - Mọi endpoint UC 13 chỉ thao tác với hội thoại `type = PROVIDER`. Nếu truyền ID của hội thoại hỗ trợ (`type = SUPPORT` thuộc UC 39), backend trả `404 NOT_FOUND`.
- **Kiến trúc REST Write + WebSocket Push (`AFTER_COMMIT`):**
  - Mọi thao tác **ghi** (gửi tin nhắn, đánh dấu đã đọc) bắt buộc gọi qua **REST API** để bảo đảm validation, khóa bi quan và lưu PostgreSQL.
  - Sau khi transaction DB **commit thành công**, backend tự đẩy sự kiện realtime qua **STOMP over WebSocket (`/ws`)** tới cả người nhận lẫn các tab đang mở của người gửi.
  - Cùng một kết nối `/ws` duy nhất phục vụ đồng thời **Chat Khách–NCC (`conversationType = "PROVIDER"`)** và **Chat Hỗ trợ/Khiếu nại (`conversationType = "SUPPORT"` — UC 33 & UC 39)**.
- **Trạng thái chưa đọc & đánh dấu đã đọc (`unreadCount` / `read_at`):**
  - Danh sách hộp thư và chi tiết hội thoại trả về chính xác `unreadCount` (số tin nhắn của NCC mà khách chưa đọc).
  - Khi khách mở phòng chat, FE gọi `POST /api/v1/customer/conversations/{id}/read` để cập nhật `read_at` và đồng bộ badge đa tab + thông báo "Đã xem" sang phía NCC qua `/user/queue/read-receipts`.
- **Không chặn khách đang nợ 70% quá hạn (MD09):** Khách hàng vẫn được mở chat, đọc và nhắn tin với NCC kể cả khi có đơn đang nợ phần còn lại quá hạn, miễn tài khoản khách đang `ACTIVE`.

### 1.2. Base URL theo môi trường
- **REST Local Development:** `http://localhost:8080`
- **WebSocket Local Development:** `ws://localhost:8080/ws` *(Production dùng `wss://<domain>/ws`)*
- **Swagger UI (dev):** `http://localhost:8080/swagger-ui/index.html`
- **Prefix khuyến nghị:** `/api/v1/customer/conversations` *(backend hỗ trợ thêm alias `/api/customer/conversations`)*

### 1.3. Định dạng dữ liệu
- **Content-Type:** `application/json;charset=UTF-8`
- **Encoding:** UTF-8
- **Ngày giờ:** ISO-8601 UTC (`YYYY-MM-DDTHH:mm:ssZ`, kiểu `Instant` lưu theo UTC trong DB)

---

## 2. Xác thực & phân quyền

### 2.1. Cơ chế xác thực (theo `SecurityConfig.java` & `StompJwtAuthChannelInterceptor.java`)
- **Role bắt buộc cho 6 REST API UC 13:** `ROLE_CUSTOMER` (`accountType = "CUSTOMER"`). Tài khoản `PROVIDER` hoặc `ADMIN` gọi vào nhận `403 ACCESS_DENIED`.
- **Cách lấy Access Token:** Đăng nhập khách hàng tại `POST /api/auth/login` (xem `tai_lieu_api/UC01_02_03_35_AUTH_KHACH_HANG.md`).
- **Cách truyền Access Token:**
  - **REST API:** HTTP header `Authorization: Bearer <accessToken>`
  - **WebSocket/STOMP:** STOMP native header `Authorization: Bearer <accessToken>` trong frame `CONNECT` *(tuyệt đối không đưa JWT lên query string URL `/ws?token=...`)*.
- **Thời hạn token (theo `application.yaml`):**
  - `accessToken`: mặc định `24h` (môi trường dùng `.env.example` có thể là `15m`) — FE đọc trường `expiresAt` từ response đăng nhập/refresh.
  - `refreshToken`: tối đa `14d` trong cookie HttpOnly `NESTIFY_REFRESH`. Làm mới qua `POST /api/auth/refresh` (cần cookie + CSRF).

### 2.2. Bảng Role × Quyền & Yêu cầu CSRF

| Nhóm endpoint / kết nối | Role được phép | `Authorization: Bearer` | Yêu cầu CSRF (`X-XSRF-TOKEN`) | Kiểm tra DB & IDOR |
| :--- | :---: | :---: | :---: | :--- |
| `POST /api/v1/customer/conversations`<br>`POST /api/v1/customer/conversations/{id}/messages`<br>`POST /api/v1/customer/conversations/{id}/read` | `CUSTOMER` | **Bắt buộc** | **Không cần** *(khi gửi kèm Bearer token)* | Kiểm tra `customer` đang `ACTIVE` trong DB + đúng chủ cuộc hội thoại (sai chủ $\rightarrow$ `403`) |
| `GET /api/v1/customer/conversations`<br>`GET /api/v1/customer/conversations/{id}`<br>`GET /api/v1/customer/conversations/{id}/messages` | `CUSTOMER` | **Bắt buộc** | Không cần | Lọc chặt theo `customerId`, ẩn phòng `SUPPORT` (`404`), sai chủ $\rightarrow$ `403` |
| `WS /ws` (STOMP `CONNECT` & `SUBSCRIBE`) | `CUSTOMER`, `PROVIDER`, `ADMIN` | **Bắt buộc** *(trong STOMP `CONNECT` header)* | Không cần | Kiểm tra JWT + DB `status == ACTIVE` + khớp `accountType` + nếu `PROVIDER` thì `!mustChangePassword` |

> **Ghi chú về CSRF (`SecurityConfig.java` dòng 107–119):**
> Khác với các lệnh `POST` của Admin (`/api/v1/admin/**`), các lệnh `POST` của Khách hàng (`/api/v1/customer/**`) **không bắt buộc CSRF** khi request có mang header `Authorization: Bearer <accessToken>`. Nếu gửi `POST` thiếu header `Authorization`, Spring Security sẽ yêu cầu CSRF hoặc trả `401 AUTHENTICATION_REQUIRED`.

---

## 3. Quy ước chung

### 3.1. Response thành công (`StandardResponse<T>`)
```json
{
  "success": true,
  "message": "Thông báo kết quả thành công",
  "data": { },
  "timestamp": "2026-12-04T00:15:00Z"
}
```

### 3.2. Phân trang hộp thư (`PageResponse<T>` nằm trong `data`)
Áp dụng cho `GET /api/v1/customer/conversations`:
```json
{
  "items": [ ],
  "page": 0,
  "size": 20,
  "totalElements": 3,
  "totalPages": 1
}
```
- `page`: chỉ số trang 0-based (`null` hoặc `< 0` $\rightarrow$ mặc định `0`).
- `size`: mặc định `20`, tối đa `50` (truyền `> 50` backend tự giới hạn về `50`; `null` hoặc `<= 0` $\rightarrow$ mặc định `20`).
- **Thứ tự sắp xếp cố định:** `updatedAt DESC, id DESC` (hội thoại có tin nhắn mới nhất luôn nổi lên đầu).

### 3.3. Phân trang cursor / polling tin nhắn (`MessagePageResponse` nằm trong `data`)
Áp dụng cho `GET /api/v1/customer/conversations/{id}/messages`:
- Mảng `items` **luôn được sắp xếp tăng dần theo `id` (`ASC`, tin cũ ở trên, tin mới ở dưới)** để FE render thẳng vào khung chat.
- Chế độ tải lần đầu: không truyền `beforeId` và `afterId` $\rightarrow$ lấy `limit` tin nhắn mới nhất.
- Chế độ cuộn lên xem tin cũ: truyền `beforeId = nextBeforeId` khi `hasMore === true`.
- Chế độ polling dự phòng (hoặc bù tin sau khi rớt WebSocket): truyền `afterId = lastMessageId`.
- **Không được truyền đồng thời cả `beforeId` và `afterId`** (backend trả `400 BUSINESS_ERROR`).

### 3.4. Response lỗi (`ApiError`)
```json
{
  "code": "VALIDATION_ERROR",
  "message": "Dữ liệu gửi lên không hợp lệ.",
  "fieldErrors": {
    "body": "Nội dung tin nhắn không được để trống"
  }
}
```
*(Trường `fieldErrors` chỉ xuất hiện khi `code = "VALIDATION_ERROR"`.)*

### 3.5. Bảng mã lỗi chung (`GlobalExceptionHandler.java` & `SecurityErrorHandler.java`)

| HTTP Status | Error Code | Khi nào xảy ra | FE nên xử lý thế nào |
| :---: | :--- | :--- | :--- |
| **400** | `VALIDATION_ERROR` | Sai Bean Validation (`@NotNull`, `@NotBlank`, `@Size`) | Hiển thị lỗi tương ứng dưới từng trường theo `fieldErrors` |
| **400** | `BUSINESS_ERROR` | Vi phạm nghiệp vụ (NCC bị khóa/ẩn chưa có đơn, trùng `beforeId` & `afterId`, `bookingId` không khớp NCC, tài khoản bị khóa...) | Hiển thị toast / banner thông báo đúng theo `message` từ backend |
| **400** | `BAD_REQUEST` | JSON sai cú pháp hoặc sai kiểu tham số trên path/query (VD: `id=abc`) | Kiểm tra payload / params phía FE |
| **401** | `AUTHENTICATION_REQUIRED` | Thiếu Access JWT, JWT sai chữ ký hoặc đã hết hạn | Chạy luồng `POST /api/auth/refresh`; nếu thất bại thì điều hướng về trang đăng nhập |
| **403** | `ACCESS_DENIED` | Sai vai trò (không phải `CUSTOMER`) hoặc cố truy cập cuộc hội thoại / đơn đặt lịch của khách hàng khác (IDOR) | Điều hướng về hộp thư hoặc hiển thị màn hình không có quyền truy cập |
| **404** | `NOT_FOUND` | Không tìm thấy cuộc hội thoại, NCC, đơn đặt lịch, hoặc truyền ID của hội thoại `SUPPORT` vào endpoint `PROVIDER` | Hiển thị trạng thái "Không tìm thấy cuộc trò chuyện" và quay lại hộp thư |
| **409** | `DATA_CONFLICT` | Xung đột ràng buộc dữ liệu ở mức DB | Thông báo lỗi ngắn và thử tải lại dữ liệu |

### 3.6. CORS (`CorsConfig.java` & `WebSocketConfig.java`)
- **Allowed Origins:** cấu hình qua `app.security.allowed-origins` (`FRONTEND_ORIGINS`, mặc định `http://localhost:5173`) — áp dụng cho cả REST (`/api/**`) lẫn WebSocket handshake (`/ws`).
- **Allowed Methods (REST):** `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`.
- **Allowed Headers (REST):** `Content-Type`, `Accept`, `Authorization`, `X-XSRF-TOKEN`.
- **Credentials:** `allowCredentials = true` (cho REST cookie refresh/CSRF).

---

## 4. Danh sách REST API (UC 13)

| STT | Method | Path *(alias)* | Mô tả ngắn | HTTP thành công | Auth / Role |
| :---: | :---: | :--- | :--- | :---: | :---: |
| 1 | `POST` | `/api/v1/customer/conversations` *(`/api/customer/conversations`)* | Mở hoặc lấy cuộc hội thoại duy nhất với một Nhà cung cấp | `200 OK` | Bearer · `CUSTOMER` |
| 2 | `GET` | `/api/v1/customer/conversations` *(`/api/customer/conversations`)* | Lấy danh sách hộp thư chat của Khách hàng với các NCC | `200 OK` | Bearer · `CUSTOMER` |
| 3 | `GET` | `/api/v1/customer/conversations/{id}` *(`/api/customer/conversations/{id}`)* | Xem chi tiết một cuộc hội thoại (kèm `canSendMessage`, `unreadCount`) | `200 OK` | Bearer · `CUSTOMER` |
| 4 | `GET` | `/api/v1/customer/conversations/{id}/messages` *(`/api/customer/conversations/{id}/messages`)* | Lấy lịch sử tin nhắn (hỗ trợ `beforeId` & `afterId`) | `200 OK` | Bearer · `CUSTOMER` |
| 5 | `POST` | `/api/v1/customer/conversations/{id}/messages` *(`/api/customer/conversations/{id}/messages`)* | Gửi tin nhắn văn bản tới Nhà cung cấp (tùy chọn gắn `bookingId`) | `201 Created` | Bearer · `CUSTOMER` |
| 6 | `POST` | `/api/v1/customer/conversations/{id}/read` *(`/api/customer/conversations/{id}/read`)* | Đánh dấu đã đọc toàn bộ tin nhắn chưa đọc từ NCC | `200 OK` | Bearer · `CUSTOMER` |

---

### 4.1. Mở hoặc lấy cuộc hội thoại với Nhà cung cấp — `POST /api/v1/customer/conversations`

**Mô tả:** Tìm hoặc tạo cuộc hội thoại duy nhất (`type = PROVIDER`) giữa Khách hàng đang đăng nhập và một Nhà cung cấp. Dùng khi khách bấm nút **"Nhắn tin"** ở trang Chi tiết dịch vụ / Hồ sơ NCC (trước khi đặt đơn) hoặc ở trang Chi tiết đơn đặt lịch.  
**Auth:** Bearer token — role: `CUSTOMER`  
**Nguồn:** `backend/src/main/java/com/homeservice/chat/controller/CustomerConversationController.java` $\rightarrow$ `openConversation()` · `ProviderChatService.java` $\rightarrow$ `openCustomerConversation()`

**Request body** (`application/json`)

| Field | Kiểu | Bắt buộc | Ràng buộc | Mô tả |
| :--- | :--- | :---: | :--- | :--- |
| `providerId` | `number` (Long) | **Có** | `@NotNull` | `accountId` của Nhà cung cấp muốn nhắn tin |
| `bookingId` | `number` (Long) | Không | Nullable | ID đơn đặt lịch nếu mở từ màn hình Chi tiết đơn; nếu truyền, backend xác thực đơn thuộc đúng cặp `(customer, provider)` |

Ví dụ:
```json
{
  "providerId": 2,
  "bookingId": 10
}
```
*(Nếu nhắn tin trước khi đặt đơn, chỉ cần gửi `{ "providerId": 2 }`.)*

**Response thành công** — `200 OK`

| Field (`data.*`) | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | Không | ID cuộc hội thoại duy nhất của cặp Khách–NCC |
| `type` | `string` (Enum) | Không | Luôn là `"PROVIDER"` |
| `created` | `boolean` | Không | `true` nếu vừa tạo mới phòng chat; `false` nếu mở lại phòng chat cũ |
| `counterpart` | `ConversationCounterpartResponse` | Không | Thông tin công khai tối giản của Nhà cung cấp (xem mục 7.1) |
| `unreadCount` | `number` (Long) | Không | Số tin nhắn của NCC mà khách chưa đọc (`0` nếu vừa tạo mới) |
| `canSendMessage` | `boolean` | Không | `true` nếu khách có thể gửi tin nhắn mới; `false` nếu một trong hai bên bị khóa hoặc NCC chưa đổi MK lần đầu |
| `cannotSendReason` | `string` | **Có** | Lý do hiển thị cho người dùng khi `canSendMessage = false`; `null` khi `canSendMessage = true` |
| `lastMessageAt` | `string` (ISO-8601 UTC) | Không | Mốc cập nhật cuối (`conversation.updatedAt`); bằng `createdAt` khi phòng vừa tạo chưa có tin nhắn |
| `createdAt` | `string` (ISO-8601 UTC) | Không | Thời điểm tạo cuộc hội thoại |
| `updatedAt` | `string` (ISO-8601 UTC) | Không | Thời điểm hoạt động gần nhất của cuộc hội thoại |

Ví dụ (`created = true`):
```json
{
  "success": true,
  "message": "Tạo cuộc trò chuyện với nhà cung cấp thành công",
  "data": {
    "id": 12,
    "type": "PROVIDER",
    "created": true,
    "counterpart": {
      "accountId": 2,
      "accountType": "PROVIDER",
      "displayName": "Trung Tâm Điện Lạnh Bách Khoa",
      "businessName": "Trung Tâm Điện Lạnh Bách Khoa",
      "logoUrl": "https://cdn.nestify.vn/providers/logo-2.png",
      "city": "Hà Nội",
      "phone": "0987654321",
      "accountStatus": "ACTIVE",
      "isVisible": true
    },
    "unreadCount": 0,
    "canSendMessage": true,
    "cannotSendReason": null,
    "lastMessageAt": "2026-12-04T00:20:00Z",
    "createdAt": "2026-12-04T00:20:00Z",
    "updatedAt": "2026-12-04T00:20:00Z"
  },
  "timestamp": "2026-12-04T00:20:00Z"
}
```
*(Nếu đã có hội thoại cũ: `message` là `"Lấy cuộc trò chuyện với nhà cung cấp thành công"` và `data.created = false`.)*

**Response lỗi**

| HTTP | Error code | Khi nào xảy ra | FE nên làm gì |
| :---: | :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR` | Thiếu `providerId` (`null`) | Kiểm tra dữ liệu `providerId` trước khi gọi API |
| `400` | `BUSINESS_ERROR` | `bookingId` thuộc NCC khác; hoặc tài khoản khách không `ACTIVE`; hoặc **chưa có hội thoại cũ** mà NCC bị `SUSPENDED` / chưa đổi mật khẩu lần đầu / đang ẩn (`isVisible = false`) và khách chưa từng có đơn với NCC này | Hiển thị thông báo `message` từ backend (không điều hướng vào phòng chat) |
| `401` | `AUTHENTICATION_REQUIRED` | Thiếu / hết hạn Access JWT | Refresh token hoặc đăng nhập lại |
| `403` | `ACCESS_DENIED` | Sai vai trò hoặc truyền `bookingId` thuộc khách hàng khác (IDOR) | Hiển thị lỗi không có quyền truy cập |
| `404` | `NOT_FOUND` | Không tồn tại Nhà cung cấp với `providerId` hoặc không tìm thấy `bookingId` | Hiển thị thông báo không tìm thấy NCC / đơn đặt lịch |

**Luồng xử lý**
1. Khóa bi quan dòng tài khoản khách hàng (`findByIdForUpdate`) chống tạo trùng khi người dùng bấm đúp hoặc mở đồng thời trên nhiều tab.
2. Xác minh tài khoản khách `CUSTOMER` + `ACTIVE`, và tải `ProviderProfile` kèm tài khoản NCC.
3. Nếu có `bookingId`: xác minh đơn tồn tại, thuộc đúng khách hàng (`403` nếu sai) và đúng nhà cung cấp (`400` nếu sai).
4. Tìm hội thoại `PROVIDER` hiện có của cặp `(customerId, providerId)`:
   - Nếu **đã có**: trả về ngay (`created = false`) kể cả khi NCC đã bị `SUSPENDED` hoặc `isVisible = false` để khách xem lại lịch sử (kèm `canSendMessage` & `cannotSendReason` thực tế).
   - Nếu **chưa có**: kiểm tra NCC phải `ACTIVE`, `!mustChangePassword`, và nếu NCC đang ẩn (`isVisible = false`) thì bắt buộc khách từng có ít nhất 1 đơn với NCC đó; đạt mới tạo bản ghi `conversations(type = PROVIDER)` (`created = true`).

**Lưu ý cho FE:**
- Endpoint này có tính **idempotent**: FE có thể gọi thẳng mỗi lần người dùng bấm nút "Nhắn tin với NCC", sau đó điều hướng sang `/messages/{data.id}`. Nếu mở từ trang Chi tiết đơn, FE nên giữ `bookingId` trên state/query của màn hình chat để tự động gắn vào tin nhắn đầu tiên khách gửi (xem API #5).

**Ví dụ cURL:**
```bash
curl -X POST "http://localhost:8080/api/v1/customer/conversations" \
  -H "Authorization: Bearer <CUSTOMER_ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"providerId": 2, "bookingId": 10}'
```

---

### 4.2. Lấy danh sách hộp thư chat của Khách hàng — `GET /api/v1/customer/conversations`

**Mô tả:** Lấy danh sách các cuộc hội thoại với Nhà cung cấp của chính Khách hàng đang đăng nhập (kèm xem trước tin nhắn cuối và số tin chưa đọc), phục vụ sidebar danh sách hộp thư.  
**Auth:** Bearer token — role: `CUSTOMER`  
**Nguồn:** `backend/src/main/java/com/homeservice/chat/controller/CustomerConversationController.java` $\rightarrow$ `getMyConversations()` · `ProviderChatService.java` $\rightarrow$ `getCustomerConversations()`

**Query params**

| Tên | Kiểu | Bắt buộc | Mặc định | Mô tả |
| :--- | :--- | :---: | :---: | :--- |
| `keyword` | `string` | Không | `null` | Tìm kiếm gần đúng (không phân biệt hoa/thường) theo `businessName` hoặc `displayName` của Nhà cung cấp |
| `unreadOnly` | `boolean` | Không | `false` / `null` | Nếu `true`: chỉ trả về các cuộc hội thoại đang có ít nhất 1 tin nhắn chưa đọc từ NCC |
| `page` | `integer` | Không | `0` | Chỉ số trang 0-based (`< 0` tự chuyển về `0`) |
| `size` | `integer` | Không | `20` | Số phần tử mỗi trang (tối đa `50`; `> 50` tự giới hạn về `50`, `<= 0` dùng `20`) |

**Response thành công** — `200 OK`

| Field (`data.items[]`) | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | Không | ID cuộc hội thoại |
| `type` | `string` (Enum) | Không | Luôn là `"PROVIDER"` |
| `counterpart` | `ConversationCounterpartResponse` | Không | Thông tin công khai của Nhà cung cấp |
| `lastMessageId` | `number` (Long) | **Có** | ID tin nhắn gần nhất (`null` nếu phòng vừa tạo chưa có tin nhắn nào) |
| `lastMessagePreview` | `string` | **Có** | Nội dung xem trước tin nhắn gần nhất, tự động cắt tối đa **120 ký tự** kèm `"..."` (`null` nếu chưa có tin nhắn) |
| `lastMessageSenderId` | `number` (Long) | **Có** | ID tài khoản người gửi tin nhắn gần nhất (`null` nếu chưa có tin nhắn) |
| `lastMessageSenderType` | `string` (Enum) | **Có** | `"CUSTOMER"` hoặc `"PROVIDER"` (`null` nếu chưa có tin nhắn) |
| `lastMessageAt` | `string` (ISO-8601 UTC) | **Có** | Thời điểm gửi tin nhắn gần nhất (`null` nếu chưa có tin nhắn) |
| `unreadCount` | `number` (Long) | Không | Số tin nhắn từ NCC mà khách chưa đọc (`>= 0`) |
| `canSendMessage` | `boolean` | Không | Còn được gửi tin nhắn mới hay không |
| `createdAt` | `string` (ISO-8601 UTC) | Không | Thời điểm tạo phòng chat |
| `updatedAt` | `string` (ISO-8601 UTC) | Không | Thời điểm hoạt động gần nhất (dùng làm khóa sắp xếp giảm dần) |

Ví dụ:
```json
{
  "success": true,
  "message": "Lấy danh sách cuộc trò chuyện thành công",
  "data": {
    "items": [
      {
        "id": 12,
        "type": "PROVIDER",
        "counterpart": {
          "accountId": 2,
          "accountType": "PROVIDER",
          "displayName": "Trung Tâm Điện Lạnh Bách Khoa",
          "businessName": "Trung Tâm Điện Lạnh Bách Khoa",
          "logoUrl": "https://cdn.nestify.vn/providers/logo-2.png",
          "city": "Hà Nội",
          "phone": "0987654321",
          "accountStatus": "ACTIVE",
          "isVisible": true
        },
        "lastMessageId": 105,
        "lastMessagePreview": "Em sẽ đến lúc 9h sáng mai chị nhé!",
        "lastMessageSenderId": 2,
        "lastMessageSenderType": "PROVIDER",
        "lastMessageAt": "2026-12-04T00:25:00Z",
        "unreadCount": 2,
        "canSendMessage": true,
        "createdAt": "2026-12-04T00:20:00Z",
        "updatedAt": "2026-12-04T00:25:00Z"
      }
    ],
    "page": 0,
    "size": 20,
    "totalElements": 1,
    "totalPages": 1
  },
  "timestamp": "2026-12-04T00:26:00Z"
}
```

**Response lỗi**

| HTTP | Error code | Khi nào xảy ra | FE nên làm gì |
| :---: | :--- | :--- | :--- |
| `400` | `BAD_REQUEST` | Sai kiểu query param (VD: `unreadOnly=abc`, `page=xyz`) | Kiểm tra định dạng query param |
| `401` | `AUTHENTICATION_REQUIRED` | Thiếu / hết hạn Access JWT | Refresh token hoặc đăng nhập lại |
| `403` | `ACCESS_DENIED` | Tài khoản không phải `CUSTOMER` | Chặn truy cập theo route role |

**Luồng xử lý**
1. Lọc chặt theo `type = PROVIDER` và `customer.id = currentCustomerId`, áp dụng `keyword` và `unreadOnly` (nếu có).
2. Sắp xếp cố định `updatedAt DESC, id DESC`, phân trang với `size <= 50`.
3. Nạp batch tin nhắn gần nhất và batch `unreadCount` cho toàn bộ danh sách trên trang.

**Lưu ý cho FE:**
- Khi `lastMessageSenderType === "CUSTOMER"`, FE có thể hiển thị tiền tố `"Bạn: "` trước `lastMessagePreview`.
- Khi `lastMessageId === null`, hiển thị placeholder như *"Chưa có tin nhắn nào"* và dùng `updatedAt` làm mốc thời gian.

**Ví dụ cURL:**
```bash
curl -X GET "http://localhost:8080/api/v1/customer/conversations?keyword=%C4%91i%E1%BB%87n%20l%E1%BA%A1nh&unreadOnly=true&page=0&size=20" \
  -H "Authorization: Bearer <CUSTOMER_ACCESS_TOKEN>"
```

---

### 4.3. Xem chi tiết một cuộc hội thoại — `GET /api/v1/customer/conversations/{id}`

**Mô tả:** Lấy thông tin chi tiết của một cuộc hội thoại `PROVIDER` (bao gồm hồ sơ công khai NCC, `unreadCount`, `canSendMessage` và `cannotSendReason`). Dùng khi người dùng truy cập thẳng URL `/messages/{id}` hoặc F5 tải lại khung chat.  
**Auth:** Bearer token — role: `CUSTOMER`  
**Nguồn:** `backend/src/main/java/com/homeservice/chat/controller/CustomerConversationController.java` $\rightarrow$ `getMyConversationDetail()` · `ProviderChatService.java` $\rightarrow$ `getCustomerConversationDetail()`

**Path params**

| Tên | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | **Có** | ID cuộc hội thoại |

**Response thành công** — `200 OK`  
Trả về `StandardResponse<ConversationDetailResponse>` (cùng schema với mục 4.1; trường `created` luôn là `false`).

Ví dụ (trường hợp NCC đã bị tạm khóa, khách vẫn đọc được lịch sử nhưng khung nhập tin bị khóa):
```json
{
  "success": true,
  "message": "Lấy chi tiết cuộc trò chuyện thành công",
  "data": {
    "id": 12,
    "type": "PROVIDER",
    "created": false,
    "counterpart": {
      "accountId": 2,
      "accountType": "PROVIDER",
      "displayName": "Trung Tâm Điện Lạnh Bách Khoa",
      "businessName": "Trung Tâm Điện Lạnh Bách Khoa",
      "logoUrl": "https://cdn.nestify.vn/providers/logo-2.png",
      "city": "Hà Nội",
      "phone": "0987654321",
      "accountStatus": "SUSPENDED",
      "isVisible": false
    },
    "unreadCount": 1,
    "canSendMessage": false,
    "cannotSendReason": "Nhà cung cấp hiện đang tạm ngừng hoạt động, không thể gửi thêm tin nhắn.",
    "lastMessageAt": "2026-12-04T00:25:00Z",
    "createdAt": "2026-12-04T00:20:00Z",
    "updatedAt": "2026-12-04T00:25:00Z"
  },
  "timestamp": "2026-12-04T00:30:00Z"
}
```

**Response lỗi**

| HTTP | Error code | Khi nào xảy ra | FE nên làm gì |
| :---: | :--- | :--- | :--- |
| `401` | `AUTHENTICATION_REQUIRED` | Thiếu / hết hạn Access JWT | Refresh token hoặc đăng nhập lại |
| `403` | `ACCESS_DENIED` | Sai vai trò hoặc cố xem phòng chat của khách hàng khác (IDOR) | Quay về hộp thư và báo không có quyền |
| `404` | `NOT_FOUND` | Không tìm thấy ID cuộc hội thoại hoặc cuộc hội thoại thuộc loại `SUPPORT` | Hiển thị trạng thái không tìm thấy cuộc trò chuyện |

**Luồng xử lý**
1. Tải cuộc hội thoại kèm chi tiết `customer`, `provider`, `provider.account`.
2. Kiểm tra `type == PROVIDER` (nếu là `SUPPORT` $\rightarrow$ `404`).
3. Kiểm tra `conversation.customer.id == customerId` (nếu khác $\rightarrow$ `403`).
4. Đếm `unreadCount` và tính `canSendMessage` / `cannotSendReason`.

**Lưu ý cho FE:**
- Khi `canSendMessage === false`, disable ô nhập tin nhắn & nút Gửi, đồng thời hiển thị banner với đúng chuỗi `cannotSendReason`. Khách hàng vẫn có thể xem toàn bộ lịch sử tin nhắn và gọi API đánh dấu đã đọc.

**Ví dụ cURL:**
```bash
curl -X GET "http://localhost:8080/api/v1/customer/conversations/12" \
  -H "Authorization: Bearer <CUSTOMER_ACCESS_TOKEN>"
```

---

### 4.4. Lấy lịch sử tin nhắn (cursor & polling) — `GET /api/v1/customer/conversations/{id}/messages`

**Mô tả:** Lấy danh sách tin nhắn trong cuộc hội thoại với NCC theo cơ chế cursor tải ngược (`beforeId`) hoặc lấy tin nhắn mới hơn (`afterId`). Mảng `items` luôn trả theo thứ tự tăng dần `id ASC`.  
**Auth:** Bearer token — role: `CUSTOMER`  
**Nguồn:** `backend/src/main/java/com/homeservice/chat/controller/CustomerConversationController.java` $\rightarrow$ `getMyConversationMessages()` · `ProviderChatService.java` $\rightarrow$ `getCustomerMessages()`

**Path params**

| Tên | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | **Có** | ID cuộc hội thoại |

**Query params**

| Tên | Kiểu | Bắt buộc | Mặc định | Mô tả |
| :--- | :--- | :---: | :---: | :--- |
| `beforeId` | `number` (Long) | Không | `null` | Tải các tin nhắn cũ hơn (`id < beforeId`) khi người dùng cuộn lên đầu khung chat. **Không dùng cùng `afterId`.** |
| `afterId` | `number` (Long) | Không | `null` | Tải các tin nhắn mới hơn (`id > afterId`) dùng để đồng bộ bù sau khi rớt WebSocket hoặc polling dự phòng. **Không dùng cùng `beforeId`.** |
| `limit` | `integer` | Không | `30` | Số tin nhắn tối đa mỗi lần gọi (`1..100`; `> 100` tự giới hạn về `100`, `<= 0` dùng `30`) |

**Response thành công** — `200 OK`

| Field (`data.*`) | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `conversationId` | `number` (Long) | Không | ID cuộc hội thoại |
| `complaintId` | `number` (Long) | **Có** | Luôn là `null` đối với chat `PROVIDER` *(DTO dùng chung với chat hỗ trợ `SUPPORT`)* |
| `canSendMessage` | `boolean` | Không | Cờ cho phép gửi tin nhắn tại thời điểm hiện tại |
| `hasMore` | `boolean` | Không | `true` nếu vẫn còn tin nhắn cũ hơn (ở chế độ mặc định/`beforeId`) hoặc còn tin nhắn mới hơn vượt `limit` (ở chế độ `afterId`) |
| `nextBeforeId` | `number` (Long) | **Có** | Cursor dùng cho lần gọi tải ngược kế tiếp (`id` của phần tử đầu tiên trong `items` khi `hasMore = true`; `null` nếu hết lịch sử hoặc đang dùng chế độ `afterId`) |
| `lastMessageId` | `number` (Long) | **Có** | `id` của tin nhắn mới nhất trong trang (nếu chế độ `afterId` không có tin mới thì giữ nguyên giá trị `afterId` đã truyền; `null` nếu phòng chưa có tin nhắn nào) |
| `items` | `MessageResponse[]` | Không | Mảng tin nhắn sắp xếp **tăng dần theo `id` (`ASC`)** |

Ví dụ:
```json
{
  "success": true,
  "message": "Lấy lịch sử tin nhắn thành công",
  "data": {
    "conversationId": 12,
    "complaintId": null,
    "canSendMessage": true,
    "hasMore": true,
    "nextBeforeId": 104,
    "lastMessageId": 105,
    "items": [
      {
        "id": 104,
        "conversationId": 12,
        "senderId": 5,
        "senderType": "CUSTOMER",
        "senderDisplayName": "Trần Thị Mai",
        "bookingId": 10,
        "bookingCode": "BK-202612-010",
        "body": "Sáng mai 9h anh mang thêm thang giúp em nhé!",
        "readAt": "2026-12-04T00:24:30Z",
        "createdAt": "2026-12-04T00:24:00Z"
      },
      {
        "id": 105,
        "conversationId": 12,
        "senderId": 2,
        "senderType": "PROVIDER",
        "senderDisplayName": "Trung Tâm Điện Lạnh Bách Khoa",
        "bookingId": null,
        "bookingCode": null,
        "body": "Em sẽ đến lúc 9h sáng mai chị nhé!",
        "readAt": null,
        "createdAt": "2026-12-04T00:25:00Z"
      }
    ]
  },
  "timestamp": "2026-12-04T00:26:00Z"
}
```

**Response lỗi**

| HTTP | Error code | Khi nào xảy ra | FE nên làm gì |
| :---: | :--- | :--- | :--- |
| `400` | `BUSINESS_ERROR` | Truyền đồng thời cả `beforeId` và `afterId` | Chỉ truyền một trong hai tham số |
| `401` | `AUTHENTICATION_REQUIRED` | Thiếu / hết hạn Access JWT | Refresh token hoặc đăng nhập lại |
| `403` | `ACCESS_DENIED` | Sai vai trò hoặc xem tin nhắn của khách hàng khác | Quay về hộp thư |
| `404` | `NOT_FOUND` | Không tìm thấy cuộc hội thoại hoặc là phòng `SUPPORT` | Hiển thị lỗi không tìm thấy |

**Luồng xử lý**
1. Kiểm tra không truyền đồng thời `beforeId` và `afterId`.
2. Xác minh cuộc hội thoại tồn tại, `type == PROVIDER` và đúng chủ `customerId`.
3. Truy vấn tối đa `effectiveLimit + 1` bản ghi (kèm `JOIN FETCH sender`, `LEFT JOIN FETCH booking` để lấy luôn `bookingCode`), tính `hasMore`, đảo chiều về `id ASC` nếu đang tải trang mới nhất hoặc `beforeId`.

**Lưu ý cho FE:**
- Khi tải thêm tin cũ bằng `beforeId`, nhớ lưu `scrollHeight` trước khi prepend `items` vào đầu danh sách để giữ nguyên vị trí cuộn của người dùng.

**Ví dụ cURL:**
```bash
# Tải 30 tin mới nhất
curl -X GET "http://localhost:8080/api/v1/customer/conversations/12/messages?limit=30" \
  -H "Authorization: Bearer <CUSTOMER_ACCESS_TOKEN>"

# Cuộn lên tải tin cũ hơn messageId = 104
curl -X GET "http://localhost:8080/api/v1/customer/conversations/12/messages?beforeId=104&limit=30" \
  -H "Authorization: Bearer <CUSTOMER_ACCESS_TOKEN>"

# Đồng bộ bù tin nhắn mới sau messageId = 105
curl -X GET "http://localhost:8080/api/v1/customer/conversations/12/messages?afterId=105&limit=50" \
  -H "Authorization: Bearer <CUSTOMER_ACCESS_TOKEN>"
```

---

### 4.5. Gửi tin nhắn văn bản tới Nhà cung cấp — `POST /api/v1/customer/conversations/{id}/messages`

**Mô tả:** Khách hàng gửi một tin nhắn văn bản vào cuộc hội thoại với Nhà cung cấp, tùy chọn đính kèm `bookingId` thuộc đúng cặp Khách–NCC. Sau khi lưu và commit DB thành công, backend tự động đẩy sự kiện `MESSAGE_CREATED` qua WebSocket `/user/queue/messages` tới cả Khách hàng và Nhà cung cấp.  
**Auth:** Bearer token — role: `CUSTOMER`  
**Nguồn:** `backend/src/main/java/com/homeservice/chat/controller/CustomerConversationController.java` $\rightarrow$ `sendMyConversationMessage()` · `ProviderChatService.java` $\rightarrow$ `sendCustomerMessage()`

**Path params**

| Tên | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | **Có** | ID cuộc hội thoại |

**Request body** (`application/json`)

| Field | Kiểu | Bắt buộc | Ràng buộc | Mô tả |
| :--- | :--- | :---: | :--- | :--- |
| `body` | `string` | **Có** | `@NotBlank`, `@Size(min = 1, max = 2000)` *(server tự `trim()` trước khi kiểm tra và lưu)* | Nội dung tin nhắn văn bản |
| `bookingId` | `number` (Long) | Không | Nullable | ID đơn đặt lịch muốn gắn ngữ cảnh cho tin nhắn (phải thuộc đúng cặp Khách–NCC của cuộc hội thoại này) |

Ví dụ:
```json
{
  "body": "Sáng mai 9h anh mang thêm thang giúp em nhé!",
  "bookingId": 10
}
```

**Response thành công** — `201 Created`

| Field (`data.*`) | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | Không | ID tin nhắn vừa tạo |
| `conversationId` | `number` (Long) | Không | ID cuộc hội thoại |
| `senderId` | `number` (Long) | Không | ID tài khoản khách hàng gửi tin |
| `senderType` | `string` (Enum) | Không | `"CUSTOMER"` |
| `senderDisplayName` | `string` | Không | Tên hiển thị của khách hàng |
| `bookingId` | `number` (Long) | **Có** | ID đơn đặt lịch gắn kèm (`null` nếu không đính kèm) |
| `bookingCode` | `string` | **Có** | Mã đơn đặt lịch (VD: `"BK-202612-010"`) nếu có `bookingId`, ngược lại `null` |
| `body` | `string` | Không | Nội dung tin nhắn đã được `trim()` |
| `readAt` | `string` (ISO-8601 UTC) | **Có** | Luôn là `null` khi vừa gửi xong |
| `createdAt` | `string` (ISO-8601 UTC) | Không | Thời điểm máy chủ ghi nhận tin nhắn |

Ví dụ:
```json
{
  "success": true,
  "message": "Gửi tin nhắn thành công",
  "data": {
    "id": 106,
    "conversationId": 12,
    "senderId": 5,
    "senderType": "CUSTOMER",
    "senderDisplayName": "Trần Thị Mai",
    "bookingId": 10,
    "bookingCode": "BK-202612-010",
    "body": "Sáng mai 9h anh mang thêm thang giúp em nhé!",
    "readAt": null,
    "createdAt": "2026-12-04T00:32:00Z"
  },
  "timestamp": "2026-12-04T00:32:00Z"
}
```

**Response lỗi**

| HTTP | Error code | Khi nào xảy ra | FE nên làm gì |
| :---: | :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR` | `body` rỗng/chỉ chứa khoảng trắng hoặc dài quá `2000` ký tự | Hiển thị lỗi ngay dưới ô nhập tin nhắn |
| `400` | `BUSINESS_ERROR` | Tài khoản khách hoặc NCC bị `SUSPENDED` / NCC chưa đổi mật khẩu lần đầu; hoặc `bookingId` không thuộc NCC của cuộc hội thoại này | Hiển thị thông báo `message`; nếu bị khóa chat thì gọi lại `GET /{id}` để cập nhật `canSendMessage = false` |
| `401` | `AUTHENTICATION_REQUIRED` | Thiếu / hết hạn Access JWT | Refresh token rồi thử gửi lại |
| `403` | `ACCESS_DENIED` | Sai vai trò, gửi vào phòng chat của khách khác, hoặc đính kèm `bookingId` thuộc khách khác | Không cho gửi và thông báo lỗi quyền |
| `404` | `NOT_FOUND` | Không tìm thấy cuộc hội thoại, cuộc hội thoại là `SUPPORT`, hoặc không tìm thấy `bookingId` | Hiển thị lỗi tương ứng |

**Luồng xử lý**
1. Validate và `trim()` nội dung `body` (`1..2000` ký tự).
2. Xác minh tài khoản khách `CUSTOMER` + `ACTIVE`.
3. Khóa bi quan dòng `conversation` (`findByIdForUpdate`), kiểm tra `type == PROVIDER` và đúng chủ `customerId`.
4. Kiểm tra điều kiện gửi (`evaluateSendability`): cả khách và NCC phải `ACTIVE`, NCC đã đổi mật khẩu lần đầu. *(Lưu ý: `provider.isVisible = false` **không** chặn gửi tin trong hội thoại đã tồn tại.)*
5. Nếu có `bookingId`: xác minh đơn tồn tại, thuộc khách và thuộc đúng NCC của cuộc hội thoại.
6. Lưu `Message(readAt = null)`, cập nhật `conversation.updatedAt = now`.
7. **Side effect (`AFTER_COMMIT`):** Phát `ChatMessageCreatedEvent` đẩy `ChatRealtimeMessageEvent` tới `/user/queue/messages` của **cả `customerId` và `providerId`**.

**Lưu ý cho FE:**
- **Chống trùng tin nhắn (Deduplication):** Vì server đẩy `MESSAGE_CREATED` về cho **cả chính khách hàng** (để đồng bộ nhiều tab), FE sẽ nhận cùng một tin nhắn từ 2 nguồn (response `201 Created` của lệnh `POST` và frame STOMP `/user/queue/messages`). FE **bắt buộc dedupe theo `message.id`** (VD: upsert vào Map/danh sách theo `id`) để không bị hiển thị 2 bong bóng giống nhau!
- Sau khi gửi xong tin đầu tiên kèm `bookingId`, FE có thể tự xóa chip đính kèm `bookingId` ở thanh soạn tin để các tin nhắn tiếp theo không lặp lại thẻ đơn trừ khi người dùng chọn lại.

**Ví dụ cURL:**
```bash
curl -X POST "http://localhost:8080/api/v1/customer/conversations/12/messages" \
  -H "Authorization: Bearer <CUSTOMER_ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"body": "Sáng mai 9h anh mang thêm thang giúp em nhé!", "bookingId": 10}'
```

---

### 4.6. Đánh dấu đã đọc tin nhắn trong cuộc hội thoại — `POST /api/v1/customer/conversations/{id}/read`

**Mô tả:** Đánh dấu đã đọc toàn bộ tin nhắn chưa đọc từ phía Nhà cung cấp (`sender_id <> customerId AND read_at IS NULL`) trong cuộc hội thoại. Thao tác có tính idempotent và vẫn hoạt động kể cả khi NCC đã bị `SUSPENDED` để khách có thể xóa chấm thông báo chưa đọc trên hộp thư cũ.  
**Auth:** Bearer token — role: `CUSTOMER`  
**Nguồn:** `backend/src/main/java/com/homeservice/chat/controller/CustomerConversationController.java` $\rightarrow$ `markMyConversationRead()` · `ProviderChatService.java` $\rightarrow$ `markCustomerConversationRead()`

**Path params**

| Tên | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | **Có** | ID cuộc hội thoại |

**Request body:** Không có body.

**Response thành công** — `200 OK`

| Field (`data.*`) | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `conversationId` | `number` (Long) | Không | ID cuộc hội thoại vừa đánh dấu đọc |
| `markedCount` | `integer` | Không | Số lượng tin nhắn của NCC thực tế vừa chuyển từ chưa đọc sang đã đọc (`0` nếu không còn tin chưa đọc) |
| `readAt` | `string` (ISO-8601 UTC) | Không | Mốc thời gian đánh dấu đã đọc của máy chủ |

Ví dụ:
```json
{
  "success": true,
  "message": "Đánh dấu đã đọc tin nhắn thành công",
  "data": {
    "conversationId": 12,
    "markedCount": 2,
    "readAt": "2026-12-04T00:35:00Z"
  },
  "timestamp": "2026-12-04T00:35:00Z"
}
```

**Response lỗi**

| HTTP | Error code | Khi nào xảy ra | FE nên làm gì |
| :---: | :--- | :--- | :--- |
| `400` | `BUSINESS_ERROR` | Tài khoản khách hàng không `ACTIVE` | Hiển thị thông báo lỗi |
| `401` | `AUTHENTICATION_REQUIRED` | Thiếu / hết hạn Access JWT | Refresh token hoặc đăng nhập lại |
| `403` | `ACCESS_DENIED` | Sai vai trò hoặc đánh dấu đọc phòng chat của khách khác | Bỏ qua / thông báo lỗi quyền |
| `404` | `NOT_FOUND` | Không tìm thấy cuộc hội thoại hoặc là phòng `SUPPORT` | Hiển thị lỗi không tìm thấy |

**Luồng xử lý**
1. Xác minh tài khoản khách `CUSTOMER` + `ACTIVE`, xác minh phòng chat `type == PROVIDER` và đúng chủ `customerId`.
2. Thực thi câu `UPDATE` hàng loạt trên bảng `messages` với điều kiện `conversation_id = :id AND sender_id <> :customerId AND read_at IS NULL`, đặt `read_at = CASE WHEN :now >= created_at THEN :now ELSE created_at END` (bảo toàn bất biến `read_at >= created_at`).
3. **Side effect (`AFTER_COMMIT`):** Nếu và chỉ nếu `markedCount > 0`, phát `ChatMessagesReadEvent` đẩy `ChatReadReceiptEvent` tới `/user/queue/read-receipts` của **cả `customerId` (đồng bộ xóa badge ở các tab khác) và `providerId` (cập nhật trạng thái "Đã xem")**. Nếu `markedCount == 0`, không đẩy sự kiện WebSocket.

**Lưu ý cho FE:**
- **Khi nào gọi API này:**
  1. Ngay khi người dùng mở một cuộc hội thoại đang có `unreadCount > 0`.
  2. Khi người dùng đang mở sẵn cuộc hội thoại đó (`document.visibilityState === 'visible'`) và nhận được tin nhắn mới từ `PROVIDER` qua `/user/queue/messages` (nên debounce ~300–500ms để gom nhiều tin liên tiếp thành 1 lần gọi).
- Không cần gọi liên tục khi `unreadCount === 0` dù endpoint là idempotent.

**Ví dụ cURL:**
```bash
curl -X POST "http://localhost:8080/api/v1/customer/conversations/12/read" \
  -H "Authorization: Bearer <CUSTOMER_ACCESS_TOKEN>"
```

---

## 5. Đặc tả WebSocket / STOMP Realtime (`/ws`) — Dùng chung `PROVIDER` & `SUPPORT`

### 5.1. Thông số kết nối & Bảo mật

**Nguồn:** `WebSocketConfig.java` · `StompJwtAuthChannelInterceptor.java` · `SecurityConfig.java` · `ChatRealtimeBroadcaster.java`

| Thuộc tính | Giá trị thực tế trong code | Lưu ý quan trọng cho FE |
| :--- | :--- | :--- |
| **Endpoint URL** | `ws://localhost:8080/ws` *(prod: `wss://<domain>/ws`)* | **Native WebSocket thuần** — backend **KHÔNG** bật SockJS. FE dùng `@stomp/stompjs` với `brokerURL`, **không** dùng `sockjs-client`. |
| **Origin kiểm duyệt** | `app.security.allowed-origins` (`http://localhost:5173`) | Kết nối từ Origin lạ bị từ chối ngay tại HTTP handshake (`403`). |
| **Xác thực (`CONNECT`)** | STOMP native header `Authorization: Bearer <accessToken>` | **Bắt buộc** truyền trong `connectHeaders` của STOMP `CONNECT` (hỗ trợ cả `Authorization` và `authorization`). Không đặt JWT lên query string URL. |
| **Kiểm tra tài khoản** | Tồn tại trong DB, khớp `role`, `status == ACTIVE`, nếu `PROVIDER` thì `!mustChangePassword` | Nếu JWT hết hạn / sai chữ ký / tài khoản bị khóa $\rightarrow$ server gửi STOMP `ERROR` và ngắt kết nối ngay lập tức. |
| **Kênh `SUBSCRIBE` hợp lệ** | Chỉ đúng **2 destination**:<br>1. `/user/queue/messages`<br>2. `/user/queue/read-receipts` | Mọi destination khác (VD: `/topic/...`, `/queue/...`, `/user/2/queue/messages`) bị chặn (`AccessDeniedException` $\rightarrow$ STOMP `ERROR`). Spring tự định tuyến theo `accountId` đã xác thực từ JWT. |
| **Lệnh `SEND` từ client** | **Bị chặn 100%** | Server ném `AccessDeniedException("Vui lòng gửi tin nhắn thông qua REST API.")`. FE **chỉ lắng nghe** trên WebSocket và luôn gửi tin/đánh dấu đọc qua REST API. |
| **Đa tab (Multi-tab)** | Hỗ trợ mặc định | Một tài khoản mở nhiều tab cùng lúc đều nhận đầy đủ sự kiện đẩy về cả hai queue. |

### 5.2. Danh sách User Queue & Hợp đồng Payload

#### Kênh 1: `/user/queue/messages` — Sự kiện có tin nhắn mới (`ChatRealtimeMessageEvent`)
Đẩy tự động sau khi DB commit từ:
- **Chat Khách–NCC (`PROVIDER`):** `ProviderChatService.sendCustomerMessage` *(và sắp tới `sendProviderMessage` của UC 24)* $\rightarrow$ đẩy tới cả `customerId` và `providerId`.
- **Chat Hỗ trợ (`SUPPORT` — UC 33 & UC 39):**
  - `SupportChatService.sendCustomerMessage`: đẩy tới `customerId` và `assignedAdminId` (nếu khiếu nại đã có Admin phụ trách).
  - `SupportChatService.sendAdminMessage`: đẩy tới `customerId` và `adminId`.

| Field | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `eventType` | `string` | Không | Luôn là `"MESSAGE_CREATED"` |
| `conversationType` | `string` (Enum) | Không | `"PROVIDER"` (chat Khách–NCC) hoặc `"SUPPORT"` (chat Hỗ trợ/Khiếu nại) |
| `conversationId` | `number` (Long) | Không | ID cuộc hội thoại |
| `complaintId` | `number` (Long) | **Có** | `null` nếu `conversationType === "PROVIDER"`; ID khiếu nại nếu `conversationType === "SUPPORT"` |
| `message` | `MessageResponse` | Không | Toàn bộ đối tượng tin nhắn giống hệt REST API (xem mục 7.1) |

Ví dụ payload chat Khách–NCC (`PROVIDER`):
```json
{
  "eventType": "MESSAGE_CREATED",
  "conversationType": "PROVIDER",
  "conversationId": 12,
  "complaintId": null,
  "message": {
    "id": 106,
    "conversationId": 12,
    "senderId": 5,
    "senderType": "CUSTOMER",
    "senderDisplayName": "Trần Thị Mai",
    "bookingId": 10,
    "bookingCode": "BK-202612-010",
    "body": "Sáng mai 9h anh mang thêm thang giúp em nhé!",
    "readAt": null,
    "createdAt": "2026-12-04T00:32:00Z"
  }
}
```

Ví dụ payload chat Hỗ trợ (`SUPPORT` — dùng chung trên cùng 1 kết nối `/ws`):
```json
{
  "eventType": "MESSAGE_CREATED",
  "conversationType": "SUPPORT",
  "conversationId": 25,
  "complaintId": 7,
  "message": {
    "id": 210,
    "conversationId": 25,
    "senderId": 1,
    "senderType": "ADMIN",
    "senderDisplayName": "Admin Hỗ Trợ",
    "bookingId": 10,
    "bookingCode": "BK-202612-010",
    "body": "Nestify đã tiếp nhận và đang liên hệ NCC chị nhé.",
    "readAt": null,
    "createdAt": "2026-12-04T00:40:00Z"
  }
}
```

#### Kênh 2: `/user/queue/read-receipts` — Sự kiện đánh dấu đã đọc (`ChatReadReceiptEvent`)
Đẩy tự động sau khi DB commit khi `POST .../conversations/{id}/read` cập nhật được ít nhất 1 tin nhắn (`markedCount > 0`) $\rightarrow$ đẩy tới cả `customerId` và `providerId`.

| Field | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `eventType` | `string` | Không | Luôn là `"MESSAGES_READ"` |
| `conversationType` | `string` (Enum) | Không | `"PROVIDER"` |
| `conversationId` | `number` (Long) | Không | ID cuộc hội thoại |
| `readerAccountId` | `number` (Long) | Không | ID tài khoản vừa thực hiện đánh dấu đã đọc |
| `readerType` | `string` (Enum) | Không | `"CUSTOMER"` hoặc `"PROVIDER"` |
| `markedCount` | `integer` | Không | Số tin nhắn vừa được đánh dấu đã đọc (`> 0`) |
| `readAt` | `string` (ISO-8601 UTC) | Không | Mốc thời gian đánh dấu đã đọc |

Ví dụ payload:
```json
{
  "eventType": "MESSAGES_READ",
  "conversationType": "PROVIDER",
  "conversationId": 12,
  "readerAccountId": 5,
  "readerType": "CUSTOMER",
  "markedCount": 2,
  "readAt": "2026-12-04T00:35:00Z"
}
```

### 5.3. Mẫu code tích hợp Frontend (`@stomp/stompjs`)

Cài đặt thư viện chuẩn cho React/TypeScript:
```bash
npm install @stomp/stompjs
```

Ví dụ service singleton quản lý 1 kết nối WebSocket dùng chung toàn app (xử lý tự động lấy Access Token mới nhất trước mỗi lần reconnect, phân luồng `PROVIDER` / `SUPPORT`, và phát callback đồng bộ bù khi reconnect):

```ts
import { Client, IFrame, IMessage } from '@stomp/stompjs';

export interface MessageResponse {
  id: number;
  conversationId: number;
  senderId: number;
  senderType: 'CUSTOMER' | 'PROVIDER' | 'ADMIN';
  senderDisplayName: string;
  bookingId: number | null;
  bookingCode: string | null;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface ChatRealtimeMessageEvent {
  eventType: 'MESSAGE_CREATED';
  conversationType: 'PROVIDER' | 'SUPPORT';
  conversationId: number;
  complaintId: number | null;
  message: MessageResponse;
}

export interface ChatReadReceiptEvent {
  eventType: 'MESSAGES_READ';
  conversationType: 'PROVIDER' | 'SUPPORT';
  conversationId: number;
  readerAccountId: number;
  readerType: 'CUSTOMER' | 'PROVIDER' | 'ADMIN';
  markedCount: number;
  readAt: string;
}

interface ChatSocketOptions {
  wsUrl: string; // VD: import.meta.env.VITE_WS_URL ?? 'ws://localhost:8080/ws'
  getAccessToken: () => Promise<string | null>; // Tự refresh nếu accessToken sắp/đã hết hạn
  onMessageCreated: (event: ChatRealtimeMessageEvent) => void;
  onMessagesRead: (event: ChatReadReceiptEvent) => void;
  onReconnected?: () => void; // Gọi GET /messages?afterId=... để bù tin nhắn bị lỡ lúc mất mạng
}

export function createChatStompClient(options: ChatSocketOptions): Client {
  let hasConnectedOnce = false;

  const client = new Client({
    brokerURL: options.wsUrl,
    reconnectDelay: 3000,
    heartbeatIncoming: 15000,
    heartbeatOutgoing: 15000,

    // Luôn lấy Access Token mới nhất trước khi CONNECT / RECONNECT (tránh dùng JWT hết hạn)
    beforeConnect: async () => {
      const token = await options.getAccessToken();
      if (!token) {
        client.deactivate();
        return;
      }
      client.connectHeaders = {
        Authorization: `Bearer ${token}`,
      };
    },

    onConnect: () => {
      client.subscribe('/user/queue/messages', (frame: IMessage) => {
        const event: ChatRealtimeMessageEvent = JSON.parse(frame.body);
        options.onMessageCreated(event);
      });

      client.subscribe('/user/queue/read-receipts', (frame: IMessage) => {
        const event: ChatReadReceiptEvent = JSON.parse(frame.body);
        options.onMessagesRead(event);
      });

      if (hasConnectedOnce) {
        options.onReconnected?.();
      }
      hasConnectedOnce = true;
    },

    onStompError: (frame: IFrame) => {
      // Thường xảy ra khi JWT hết hạn hoặc tài khoản bị SUSPENDED lúc CONNECT
      console.error('[STOMP ERROR]', frame.headers['message'], frame.body);
    },
  });

  return client;
}
```

> **Lưu ý khi đăng xuất (Logout):** Khi người dùng gọi `POST /api/auth/logout`, FE bắt buộc gọi `await stompClient.deactivate()` để đóng phiên WebSocket hiện tại và xóa sạch state hộp thư trong store.

---

## 6. Luồng nghiệp vụ liên API

### 6.1. Luồng Khách hàng mở chat, nhắn tin realtime và đánh dấu đã đọc

```mermaid
sequenceDiagram
    actor KH as Khách hàng (FE)
    participant REST as REST API (/api/v1/customer/conversations)
    participant WS as STOMP Broker (/ws)
    actor NCC as Nhà cung cấp (FE)

    Note over KH,WS: Sau khi đăng nhập, FE mở sẵn 1 kết nối WS /ws duy nhất
    KH->>WS: STOMP CONNECT (Authorization: Bearer <customerJwt>)
    KH->>WS: SUBSCRIBE /user/queue/messages & /user/queue/read-receipts

    KH->>REST: POST /api/v1/customer/conversations { providerId, bookingId? }
    REST-->>KH: 200 OK { id, created, counterpart, unreadCount, canSendMessage }

    KH->>REST: GET /api/v1/customer/conversations/{id}/messages?limit=30
    REST-->>KH: 200 OK { items (ASC), hasMore, nextBeforeId, lastMessageId }

    opt unreadCount > 0
        KH->>REST: POST /api/v1/customer/conversations/{id}/read
        REST-->>KH: 200 OK { conversationId, markedCount, readAt }
        WS-->>KH: /user/queue/read-receipts (đồng bộ tắt badge ở tab khác)
        WS-->>NCC: /user/queue/read-receipts (hiển thị "Đã xem")
    end

    KH->>REST: POST /api/v1/customer/conversations/{id}/messages { body, bookingId? }
    REST-->>KH: 201 Created { id, body, bookingCode, createdAt }
    WS-->>NCC: /user/queue/messages (MESSAGE_CREATED, PROVIDER)
    WS-->>KH: /user/queue/messages (đồng bộ đa tab — FE dedupe theo message.id)
```

### 6.2. Luồng đồng bộ bù khi rớt mạng / chuyển đổi tab

```mermaid
sequenceDiagram
    actor KH as Khách hàng (FE)
    participant WS as STOMP Broker (/ws)
    participant REST as REST API

    Note over KH,WS: Mất kết nối mạng tạm thời -> STOMP tự reconnect sau 3s
    KH->>WS: beforeConnect() lấy Access Token mới nhất
    KH->>WS: STOMP CONNECT + SUBSCRIBE lại 2 user queue
    WS-->>KH: CONNECTED (kích hoạt onReconnected)

    KH->>REST: GET /api/v1/customer/conversations/{activeId}/messages?afterId={lastMessageId}&limit=50
    REST-->>KH: 200 OK { items: [các tin bị lỡ], lastMessageId }
    KH->>REST: GET /api/v1/customer/conversations?page=0&size=20
    REST-->>KH: 200 OK (cập nhật lại unreadCount & thứ tự hộp thư)
```

---

## 7. Data models & Enum

### 7.1. Schema dùng chung

#### `ConversationCounterpartResponse` (khi Khách hàng xem Nhà cung cấp)
| Field | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `accountId` | `number` (Long) | Không | ID tài khoản đối phương (`provider.accountId`) |
| `accountType` | `AccountType` | Không | `"PROVIDER"` |
| `displayName` | `string` | Không | Tên hiển thị của tài khoản (fallback `businessName`) |
| `businessName` | `string` | **Có** | Tên cơ sở/doanh nghiệp của Nhà cung cấp |
| `logoUrl` | `string` | **Có** | URL ảnh đại diện / logo Nhà cung cấp |
| `city` | `string` | **Có** | Thành phố hoạt động của Nhà cung cấp |
| `phone` | `string` | **Có** | Số điện thoại liên hệ của Nhà cung cấp |
| `accountStatus` | `AccountStatus` | **Có** | Trạng thái tài khoản (`ACTIVE`, `SUSPENDED`, `PENDING_EMAIL`) |
| `isVisible` | `boolean` | **Có** | Cờ hồ sơ NCC đang hiển thị công khai trên sàn hay đang tạm ẩn |

#### `MessageResponse` (dùng chung cho REST và WebSocket `MESSAGE_CREATED`)
| Field | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | Không | ID tin nhắn (tăng dần theo thời gian) |
| `conversationId` | `number` (Long) | Không | ID cuộc hội thoại |
| `senderId` | `number` (Long) | Không | ID tài khoản người gửi |
| `senderType` | `AccountType` | Không | Vai trò người gửi (`CUSTOMER`, `PROVIDER`, `ADMIN`) |
| `senderDisplayName` | `string` | Không | Tên hiển thị của người gửi |
| `bookingId` | `number` (Long) | **Có** | ID đơn đặt lịch gắn kèm tin nhắn (nếu có) |
| `bookingCode` | `string` | **Có** | Mã đơn đặt lịch hiển thị (VD: `BK-202612-010`), `null` nếu `bookingId = null` |
| `body` | `string` | Không | Nội dung văn bản tin nhắn (`1..2000` ký tự) |
| `readAt` | `string` (ISO-8601 UTC) | **Có** | Thời điểm đối phương đã đọc tin (`null` = chưa đọc) |
| `createdAt` | `string` (ISO-8601 UTC) | Không | Thời điểm gửi tin nhắn |

### 7.2. Bảng Enum

#### `ConversationType` (`com.homeservice.chat.enums.ConversationType`)
| Giá trị | Ý nghĩa |
| :--- | :--- |
| `PROVIDER` | Cuộc hội thoại trực tiếp giữa Khách hàng và Nhà cung cấp (UC 13 & UC 24) |
| `SUPPORT` | Cuộc hội thoại hỗ trợ / khiếu nại giữa Khách hàng và Quản trị viên (UC 33 & UC 39) |

#### `AccountType` (`com.homeservice.account.enums.AccountType`)
| Giá trị | Ý nghĩa |
| :--- | :--- |
| `CUSTOMER` | Khách hàng |
| `PROVIDER` | Nhà cung cấp dịch vụ |
| `ADMIN` | Quản trị viên |

#### `AccountStatus` (`com.homeservice.account.enums.AccountStatus`)
| Giá trị | Ý nghĩa |
| :--- | :--- |
| `PENDING_EMAIL` | Chưa xác thực email |
| `ACTIVE` | Đang hoạt động bình thường |
| `SUSPENDED` | Đã bị tạm khóa (không được gửi tin nhắn mới và bị từ chối kết nối `/ws`) |

---

## 8. Lưu ý tích hợp cho Frontend

1. **Quản lý 1 kết nối WebSocket duy nhất ở tầng App Layout:**
   - Khởi tạo `stompClient` một lần sau khi người dùng đăng nhập thành công (không tạo kết nối mới trong từng component con).
   - Phân luồng sự kiện đến từ `/user/queue/messages` theo `event.conversationType`:
     - Nếu `"PROVIDER"` $\rightarrow$ cập nhật store Hộp thư Chat NCC (`event.conversationId`).
     - Nếu `"SUPPORT"` $\rightarrow$ cập nhật store Chat Hỗ trợ / Khiếu nại (`event.complaintId`).
2. **Xử lý chống trùng tin nhắn (`message.id`):**
   - Luôn dedupe theo `message.id` khi thêm tin nhắn vào danh sách (giữa kết quả `201 Created` của `POST /messages` và sự kiện `MESSAGE_CREATED` từ `/user/queue/messages`).
3. **Cập nhật hộp thư realtime không cần reload:**
   - Khi nhận `MESSAGE_CREATED` (`conversationType === "PROVIDER"`):
     - Đưa cuộc hội thoại `event.conversationId` lên đầu danh sách hộp thư, cập nhật `lastMessageId`, `lastMessagePreview` (cắt 120 ký tự), `lastMessageSenderType`, `lastMessageAt`, `updatedAt`.
     - Nếu `message.senderId !== currentUserId` **và** người dùng không đang mở đúng phòng chat đó $\rightarrow$ tăng `unreadCount += 1`.
     - Nếu người dùng đang mở đúng phòng chat đó và tab đang hiển thị $\rightarrow$ gọi `POST /api/v1/customer/conversations/{id}/read` (debounce 300–500ms).
     - Nếu cuộc hội thoại chưa có trong danh sách hiện tại trên FE (VD: NCC vừa chủ động nhắn lần đầu ở UC 24) $\rightarrow$ gọi lại `GET /api/v1/customer/conversations?page=0&size=20` để nạp thông tin `counterpart`.
4. **Cập nhật trạng thái "Đã xem" & đồng bộ badge đa tab từ `/user/queue/read-receipts`:**
   - Khi `event.readerAccountId === currentUserId`: đặt `unreadCount = 0` cho `event.conversationId` trên mọi tab đang mở của khách hàng.
   - Khi `event.readerAccountId !== currentUserId` (phía đối phương đã đọc): đánh dấu các tin nhắn do mình gửi có `readAt === null` trong `event.conversationId` sang `readAt = event.readAt` để hiển thị chữ **"Đã xem"** ngay lập tức!
5. **Xử lý Access Token hết hạn trên WebSocket:**
   - Access JWT không được tự động gia hạn trên một phiên WebSocket đang chạy; khi phiên rớt hoặc nhận STOMP `ERROR`, callback `beforeConnect` phải kiểm tra/gọi `POST /api/auth/refresh` để lấy Access JWT mới trước khi gửi frame `CONNECT`.
6. **Chế độ dự phòng (Fallback Polling):**
   - Nếu trình duyệt/mạng chặn WebSocket hoàn toàn, FE có thể tự fallback sang gọi `GET /api/v1/customer/conversations/{id}/messages?afterId={lastMessageId}` mỗi 5–10 giây khi đang mở khung chat.
7. **Không dùng SockJS và không đưa JWT lên URL:**
   - Backend chỉ bật Native WebSocket tại `/ws` (không gọi `.withSockJS()`).
   - Tuyệt đối không gắn `?token=...` lên URL `/ws` vì `StompJwtAuthChannelInterceptor` chỉ đọc header `Authorization` của STOMP frame `CONNECT`.

---

## 9. Điểm cần xác nhận

1. **Khác biệt nhỏ của trường `lastMessageAt` giữa Danh sách và Chi tiết:**
   - Trong `GET /api/v1/customer/conversations` (`ConversationMapper.java` dòng 38, 48): `lastMessageAt` là `null` nếu phòng chat mới tạo chưa có tin nhắn nào.
   - Trong `POST /api/v1/customer/conversations` và `GET /api/v1/customer/conversations/{id}` (`ConversationMapper.java` dòng 75): `lastMessageAt` hiện map từ `conversation.getUpdatedAt()` (nên không `null`, bằng `createdAt` khi phòng chưa có tin nhắn). FE nên lưu ý không dựa vào `detail.lastMessageAt !== null` để kết luận phòng đã có tin nhắn mà dựa vào `messages.items.length > 0`.
2. **Phạm vi UC 24 (6 REST API phía Nhà cung cấp `/api/v1/provider/conversations`):**
   - Tài liệu này bàn giao trọn vẹn **UC 13 (phía Khách hàng)** và **hạ tầng WebSocket `/ws` dùng chung**. 6 REST API phía Nhà cung cấp (**UC 24**) sẽ được triển khai và bàn giao tiếp theo cùng với tài liệu tương ứng cho Minh.
3. **Tin nhắn văn bản thuần (chưa hỗ trợ upload ảnh/tệp trong chat):**
   - Hiện tại `SendMessageRequest` chỉ hỗ trợ văn bản `body` (`1..2000` ký tự) và đính kèm tham chiếu `bookingId` theo đúng thiết kế CSDL bảng `messages`.

---

## 10. Changelog

| Phiên bản | Ngày | Nội dung thay đổi |
| :---: | :---: | :--- |
| `1.0.0` | 04/12/2026 | Phát hành tài liệu bàn giao đầy đủ 6 REST API UC 13 (Khách hàng chat với Nhà cung cấp) và đặc tả WebSocket/STOMP realtime `/ws` dùng chung cho `PROVIDER` & `SUPPORT`. |
