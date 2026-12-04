# Nestify — Tài Liệu Tích Hợp API (Handoff Frontend)

**Module:** Chat Nhà cung cấp – Khách hàng & Hạ tầng Realtime WebSocket/STOMP (Provider Chat & Messaging)  
**Use Case:** UC24 — Nhà cung cấp nhận tin nhắn, trao đổi trực tiếp với Khách hàng (phối hợp đối xứng với UC13 trên cùng kênh WebSocket `/ws`)  
**Phiên bản:** 1.0.0  
**Ngày cập nhật:** 04/12/2026  
**Người phụ trách backend:** Nguyễn Đình Thủy  
**Người nhận bàn giao frontend:** Minh *(Khu vực Nhà cung cấp — phối hợp cùng component chat dùng chung của TLam tại `tai_lieu_api/UC13_KHACH_CHAT_VOI_NCC.md`)*

---

## Mục lục

1. [Tổng quan](#1-tổng-quan)
2. [Xác thực & phân quyền](#2-xác-thực--phân-quyền)
3. [Quy ước chung](#3-quy-ước-chung)
4. [Danh sách REST API (UC 24)](#4-danh-sách-rest-api-uc-24)
   - [4.1. Mở hoặc lấy cuộc hội thoại với Khách hàng](#41-mở-hoặc-lấy-cuộc-hội-thoại-với-khách-hàng--post-apiv1providerconversations)
   - [4.2. Lấy danh sách hộp thư chat của Nhà cung cấp](#42-lấy-danh-sách-hộp-thư-chat-của-nhà-cung-cấp--get-apiv1providerconversations)
   - [4.3. Xem chi tiết một cuộc hội thoại](#43-xem-chi-tiết-một-cuộc-hội-thoại--get-apiv1providerconversationsid)
   - [4.4. Lấy lịch sử tin nhắn (cursor & polling)](#44-lấy-lịch-sử-tin-nhắn-cursor--polling--get-apiv1providerconversationsidmessages)
   - [4.5. Gửi tin nhắn văn bản tới Khách hàng](#45-gửi-tin-nhắn-văn-bản-tới-khách-hàng--post-apiv1providerconversationsidmessages)
   - [4.6. Đánh dấu đã đọc tin nhắn từ Khách hàng](#46-đánh-dấu-đã-đọc-tin-nhắn-từ-khách-hàng--post-apiv1providerconversationsidread)
5. [Đặc tả WebSocket / STOMP Realtime (`/ws`) cho phía Nhà cung cấp](#5-đặc-tả-websocket--stomp-realtime-ws-cho-phía-nhà-cung-cấp)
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
Tài liệu đặc tả trọn bộ **6 REST API phía Nhà cung cấp (`PROVIDER`)** thuộc **UC 24** và cách tích hợp **WebSocket/STOMP realtime `/ws`** cho màn hình Chat trong Khu vực Nhà cung cấp (Provider Portal), hoạt động đối xứng 100% với **UC 13** phía Khách hàng (`tai_lieu_api/UC13_KHACH_CHAT_VOI_NCC.md`):

- **Dùng chung 1 phòng chat duy nhất cho mỗi cặp `(Khách hàng, Nhà cung cấp)` (`conversations.type = PROVIDER`):**
  - Dù Khách hàng mở hội thoại trước (UC 13) hay Nhà cung cấp chủ động mở hội thoại trước (UC 24), cả hai đều trỏ vào **cùng một bản ghi `Conversation` duy nhất**.
  - **Không bắt buộc phải có `bookingId`:** Nhà cung cấp có thể mở cuộc hội thoại trực tiếp bằng `customerId` (không cần đơn đặt lịch), **hoặc** truyền `bookingId` từ màn hình Quản lý đơn của NCC để backend tự động suy ra khách hàng và xác thực quyền sở hữu đơn.
  - Khi gửi từng tin nhắn, NCC có thể tùy chọn gắn `bookingId` thuộc đúng cặp Khách–NCC đó để bong bóng tin nhắn hiển thị thẻ mã đơn (`bookingCode`, VD: `BK-202612-010`).
- **Tái sử dụng 100% cấu trúc DTO với UC 13:**
  - `ConversationSummaryResponse`, `ConversationDetailResponse`, `MessagePageResponse`, `MessageResponse`, `MarkConversationReadResponse` giống hệt UC 13 (chỉ khác trường `counterpart` ở phía NCC mang thông tin `CUSTOMER`), giúp Minh và TLam tái sử dụng trực tiếp một bộ UI component chat chung.
- **Kiểm tra trạng thái NCC tức thời ở mọi API (`ProviderAccountGuard`):**
  - Kể cả khi Access JWT cũ chưa hết hạn, nếu Admin khóa tài khoản NCC (`SUSPENDED`) hoặc tài khoản chưa đổi mật khẩu lần đầu (`mustChangePassword = true`), tất cả 6 REST API UC 24 và kết nối STOMP `/ws` đều từ chối ngay với `403 ACCESS_DENIED`.
  - Ngược lại, nếu NCC chỉ đang **tạm ẩn hồ sơ trên sàn (`isVisible = false`)**, NCC vẫn sử dụng toàn bộ chức năng hộp thư và gửi/nhận tin nhắn bình thường.
- **Kiến trúc REST Write + WebSocket Push (`AFTER_COMMIT`):**
  - Mọi thao tác ghi (`POST /conversations`, `POST .../messages`, `POST .../read`) đi qua REST API.
  - Sau khi DB commit thành công, sự kiện `MESSAGE_CREATED` và `MESSAGES_READ` được đẩy realtime qua `/ws` tới cả Khách hàng và các tab đang mở của Nhà cung cấp.

### 1.2. Base URL theo môi trường
- **REST Local Development:** `http://localhost:8080`
- **WebSocket Local Development:** `ws://localhost:8080/ws` *(Production dùng `wss://<domain>/ws`)*
- **Swagger UI (dev):** `http://localhost:8080/swagger-ui/index.html`
- **Prefix khuyến nghị:** `/api/v1/provider/conversations` *(backend hỗ trợ thêm alias `/api/provider/conversations`)*

### 1.3. Định dạng dữ liệu
- **Content-Type:** `application/json;charset=UTF-8`
- **Encoding:** UTF-8
- **Ngày giờ:** ISO-8601 UTC (`YYYY-MM-DDTHH:mm:ssZ`, kiểu `Instant`)

---

## 2. Xác thực & phân quyền

### 2.1. Cơ chế xác thực (`SecurityConfig.java`, `ProviderAccountGuard.java` & `UC17`)
- **Role bắt buộc:** `ROLE_PROVIDER` (`accountType = "PROVIDER"`). Tài khoản `CUSTOMER` hoặc `ADMIN` gọi vào nhận `403 ACCESS_DENIED`.
- **Điều kiện bắt buộc của tài khoản NCC:**
  - Đã đăng nhập qua `POST /api/auth/login/provider` (`tai_lieu_api/UC17_DANG_NHAP_NCC.md`) và đã hoàn tất đổi mật khẩu lần đầu (`mustChangePassword = false` — xem `tai_lieu_api/UC42_DOI_MAT_KHAU_LAN_DAU.md`).
  - Trạng thái tài khoản trong DB đang là `ACTIVE`.
- **Cách truyền Access Token:**
  - **REST API:** HTTP header `Authorization: Bearer <accessToken>`
  - **WebSocket/STOMP:** STOMP native header `Authorization: Bearer <accessToken>` trong frame `CONNECT` *(không đưa token lên URL query string)*.
- **Thời hạn token (`application.yaml`):**
  - `accessToken`: mặc định `24h` (`.env.example`: `15m`) — đọc trường `expiresAt` từ response login/refresh.
  - `refreshToken`: tối đa `14d` trong cookie HttpOnly `NESTIFY_REFRESH`. Làm mới qua `POST /api/auth/refresh` (cần cookie + CSRF).

### 2.2. Bảng Role × Quyền & Yêu cầu CSRF

| Nhóm endpoint / kết nối | Role được phép | `Authorization: Bearer` | Yêu cầu CSRF (`X-XSRF-TOKEN`) | Kiểm tra DB (`ProviderAccountGuard`) & IDOR |
| :--- | :---: | :---: | :---: | :--- |
| `POST /api/v1/provider/conversations`<br>`POST /api/v1/provider/conversations/{id}/messages`<br>`POST /api/v1/provider/conversations/{id}/read` | `PROVIDER` | **Bắt buộc** | **Không cần** *(khi gửi kèm Bearer token)* | Bắt buộc `ACTIVE` + `!mustChangePassword` (`403` nếu vi phạm) + đúng NCC sở hữu hội thoại/đơn (`403` nếu IDOR) |
| `GET /api/v1/provider/conversations`<br>`GET /api/v1/provider/conversations/{id}`<br>`GET /api/v1/provider/conversations/{id}/messages` | `PROVIDER` | **Bắt buộc** | Không cần | Bắt buộc `ACTIVE` + `!mustChangePassword` (`403`), ẩn phòng `SUPPORT` (`404`), sai NCC sở hữu $\rightarrow$ `403` |
| `WS /ws` (STOMP `CONNECT` & `SUBSCRIBE`) | `PROVIDER`, `CUSTOMER`, `ADMIN` | **Bắt buộc** *(trong STOMP `CONNECT` header)* | Không cần | Kiểm tra JWT + DB `status == ACTIVE` + khớp `PROVIDER` + `!mustChangePassword` |

> **Lưu ý về CSRF (`SecurityConfig.java` dòng 107–119):**
> Khác với các lệnh `POST` của Admin (`/api/v1/admin/**`) hay các endpoint `/api/auth/**`, các lệnh `POST` nghiệp vụ của Nhà cung cấp dưới `/api/v1/provider/**` **không yêu cầu CSRF** khi request có gửi kèm header `Authorization: Bearer <accessToken>`.

---

## 3. Quy ước chung

### 3.1. Response thành công (`StandardResponse<T>`)
```json
{
  "success": true,
  "message": "Thông báo kết quả thành công",
  "data": { },
  "timestamp": "2026-12-04T13:30:00Z"
}
```

### 3.2. Phân trang hộp thư (`PageResponse<T>` nằm trong `data`)
Áp dụng cho `GET /api/v1/provider/conversations`:
```json
{
  "items": [ ],
  "page": 0,
  "size": 20,
  "totalElements": 5,
  "totalPages": 1
}
```
- `page`: chỉ số trang 0-based (`null` hoặc `< 0` $\rightarrow$ mặc định `0`).
- `size`: mặc định `20`, tối đa `50` (truyền `> 50` tự giới hạn về `50`; `null` hoặc `<= 0` $\rightarrow$ `20`).
- **Thứ tự sắp xếp cố định:** `updatedAt DESC, id DESC` (cuộc hội thoại vừa có tin nhắn mới nhất luôn đứng đầu danh sách).

### 3.3. Phân trang cursor / polling tin nhắn (`MessagePageResponse` nằm trong `data`)
Áp dụng cho `GET /api/v1/provider/conversations/{id}/messages`:
- Mảng `items` **luôn sắp xếp tăng dần theo `id` (`ASC`, cũ $\rightarrow$ mới)** để render thẳng từ trên xuống dưới.
- Tải trang đầu: không truyền `beforeId` và `afterId` $\rightarrow$ lấy `limit` tin nhắn mới nhất.
- Cuộn lên tải tin cũ: truyền `beforeId = nextBeforeId` khi `hasMore === true`.
- Đồng bộ bù / polling tin mới: truyền `afterId = lastMessageId`.
- **Không được truyền đồng thời cả `beforeId` và `afterId`** (`400 BUSINESS_ERROR`).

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

### 3.5. Bảng mã lỗi chung (`GlobalExceptionHandler.java` & `SecurityErrorHandler.java`)

| HTTP Status | Error Code | Khi nào xảy ra | FE nên xử lý thế nào |
| :---: | :--- | :--- | :--- |
| **400** | `VALIDATION_ERROR` | Sai Bean Validation (`@NotBlank`, `@Size` trên `SendMessageRequest.body`) | Hiển thị lỗi ngay dưới ô nhập theo `fieldErrors` |
| **400** | `BUSINESS_ERROR` | Thiếu cả `customerId` lẫn `bookingId` khi mở chat; khách hàng đang bị `SUSPENDED` khi tạo phòng mới hoặc gửi tin; `bookingId` không khớp khách hàng của phòng chat; truyền đồng thời `beforeId` & `afterId` | Hiển thị toast / banner theo đúng `message` tiếng Việt từ backend |
| **400** | `BAD_REQUEST` | JSON sai cú pháp hoặc sai kiểu dữ liệu trên path/query | Kiểm tra lại payload / query params |
| **401** | `AUTHENTICATION_REQUIRED` | Thiếu Access JWT, JWT sai chữ ký hoặc đã hết hạn | Gọi `POST /api/auth/refresh`; nếu thất bại thì điều hướng về `/login/provider` |
| **403** | `ACCESS_DENIED` | Sai vai trò; hoặc tài khoản NCC bị `SUSPENDED` / `mustChangePassword = true` (`ProviderAccountGuard`); hoặc cố truy cập cuộc hội thoại / đơn đặt lịch của NCC khác (IDOR) | Nếu lỗi do tài khoản bị khóa/chưa đổi MK: kiểm tra `GET /api/auth/me` để đăng xuất hoặc chuyển trang đổi mật khẩu; nếu IDOR: quay về hộp thư NCC |
| **404** | `NOT_FOUND` | Không tìm thấy cuộc hội thoại, khách hàng, đơn đặt lịch, hoặc truyền ID của hội thoại `SUPPORT` vào endpoint `PROVIDER` | Hiển thị trạng thái không tìm thấy và quay lại hộp thư |
| **409** | `DATA_CONFLICT` | Xung đột ràng buộc dữ liệu ở mức DB | Thông báo lỗi ngắn và thử tải lại dữ liệu |

---

## 4. Danh sách REST API (UC 24)

| STT | Method | Path *(alias)* | Mô tả ngắn | HTTP thành công | Auth / Role |
| :---: | :---: | :--- | :--- | :---: | :---: |
| 1 | `POST` | `/api/v1/provider/conversations` *(`/api/provider/conversations`)* | NCC mở hoặc lấy cuộc hội thoại với Khách hàng (`customerId` hoặc `bookingId`) | `200 OK` | Bearer · `PROVIDER` |
| 2 | `GET` | `/api/v1/provider/conversations` *(`/api/provider/conversations`)* | Lấy danh sách hộp thư chat của NCC (tìm theo tên/SĐT khách, lọc `unreadOnly`) | `200 OK` | Bearer · `PROVIDER` |
| 3 | `GET` | `/api/v1/provider/conversations/{id}` *(`/api/provider/conversations/{id}`)* | Xem chi tiết một cuộc hội thoại với Khách hàng | `200 OK` | Bearer · `PROVIDER` |
| 4 | `GET` | `/api/v1/provider/conversations/{id}/messages` *(`/api/provider/conversations/{id}/messages`)* | Lấy lịch sử tin nhắn (hỗ trợ `beforeId` & `afterId`) | `200 OK` | Bearer · `PROVIDER` |
| 5 | `POST` | `/api/v1/provider/conversations/{id}/messages` *(`/api/provider/conversations/{id}/messages`)* | NCC gửi tin nhắn văn bản tới Khách hàng (tùy chọn gắn `bookingId`) | `201 Created` | Bearer · `PROVIDER` |
| 6 | `POST` | `/api/v1/provider/conversations/{id}/read` *(`/api/provider/conversations/{id}/read`)* | NCC đánh dấu đã đọc toàn bộ tin nhắn chưa đọc từ Khách hàng | `200 OK` | Bearer · `PROVIDER` |

---

### 4.1. Mở hoặc lấy cuộc hội thoại với Khách hàng — `POST /api/v1/provider/conversations`

**Mô tả:** Tìm hoặc tạo cuộc hội thoại duy nhất (`type = PROVIDER`) giữa Nhà cung cấp đang đăng nhập và một Khách hàng. Dùng khi NCC bấm nút **"Nhắn tin cho khách"** trên trang Chi tiết đơn được giao (UC 40 — truyền `bookingId`) hoặc mở chat trực tiếp với một khách hàng bất kỳ qua `customerId` mà **không bắt buộc phải có đơn đặt lịch**.  
**Auth:** Bearer token — role: `PROVIDER`  
**Nguồn:** `backend/src/main/java/com/homeservice/chat/controller/ProviderConversationController.java` $\rightarrow$ `openConversation()` · `ProviderChatService.java` $\rightarrow$ `openProviderConversation()`

**Request body** (`application/json`)

| Field | Kiểu | Bắt buộc | Ràng buộc | Mô tả |
| :--- | :--- | :---: | :--- | :--- |
| `customerId` | `number` (Long) | **Có điều kiện** | Bắt buộc truyền **ít nhất 1 trong 2** trường `customerId` hoặc `bookingId`. Tài khoản đích phải có vai trò `CUSTOMER`. | ID tài khoản Khách hàng muốn trò chuyện trực tiếp |
| `bookingId` | `number` (Long) | **Có điều kiện** | Bắt buộc nếu không truyền `customerId`. Đơn phải thuộc đúng `currentProviderId`; nếu truyền đồng thời cả `customerId` thì đơn phải thuộc đúng `customerId` đó. | ID đơn đặt lịch thuộc NCC (hệ thống tự suy ra `customerId` từ đơn) |

Ví dụ 1 — Mở từ màn hình Chi tiết đơn của NCC (chỉ cần `bookingId`):
```json
{
  "bookingId": 10
}
```

Ví dụ 2 — Mở trực tiếp với Khách hàng mà không cần gắn đơn:
```json
{
  "customerId": 5
}
```

**Response thành công** — `200 OK`

| Field (`data.*`) | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | Không | ID cuộc hội thoại duy nhất của cặp Khách–NCC |
| `type` | `string` (Enum) | Không | Luôn là `"PROVIDER"` |
| `created` | `boolean` | Không | `true` nếu vừa tạo mới phòng chat; `false` nếu mở lại phòng chat đã có |
| `counterpart` | `ConversationCounterpartResponse` | Không | Thông tin của Khách hàng đối phương (`accountType = "CUSTOMER"`, xem mục 7.1) |
| `unreadCount` | `number` (Long) | Không | Số tin nhắn của Khách hàng mà NCC chưa đọc (`0` nếu vừa tạo mới) |
| `canSendMessage` | `boolean` | Không | `true` nếu hai bên đều đang `ACTIVE`; `false` nếu khách hàng đã bị `SUSPENDED` |
| `cannotSendReason` | `string` | **Có** | Lý do tiếng Việt khi `canSendMessage = false`; `null` khi `canSendMessage = true` |
| `lastMessageAt` | `string` (ISO-8601 UTC) | Không | Mốc cập nhật cuối (`conversation.updatedAt`) |
| `createdAt` | `string` (ISO-8601 UTC) | Không | Thời điểm tạo cuộc hội thoại |
| `updatedAt` | `string` (ISO-8601 UTC) | Không | Thời điểm hoạt động gần nhất |

Ví dụ (`created = true`):
```json
{
  "success": true,
  "message": "Tạo cuộc trò chuyện với khách hàng thành công",
  "data": {
    "id": 12,
    "type": "PROVIDER",
    "created": true,
    "counterpart": {
      "accountId": 5,
      "accountType": "CUSTOMER",
      "displayName": "Trần Thị Mai",
      "businessName": null,
      "logoUrl": null,
      "city": null,
      "phone": "0933445566",
      "accountStatus": "ACTIVE",
      "isVisible": null
    },
    "unreadCount": 0,
    "canSendMessage": true,
    "cannotSendReason": null,
    "lastMessageAt": "2026-12-04T13:30:00Z",
    "createdAt": "2026-12-04T13:30:00Z",
    "updatedAt": "2026-12-04T13:30:00Z"
  },
  "timestamp": "2026-12-04T13:30:00Z"
}
```
*(Nếu phòng chat đã tồn tại: `message` là `"Lấy cuộc trò chuyện với khách hàng thành công"` và `data.created = false`.)*

**Response lỗi**

| HTTP | Error code | Khi nào xảy ra | FE nên làm gì |
| :---: | :--- | :--- | :--- |
| `400` | `BUSINESS_ERROR` | Không truyền cả `customerId` lẫn `bookingId`; hoặc `bookingId` không khớp `customerId` truyền kèm; hoặc tài khoản đích không phải `CUSTOMER`; hoặc **chưa có hội thoại cũ** mà khách hàng đang bị `SUSPENDED` / `PENDING_EMAIL` | Hiển thị thông báo `message` từ backend |
| `401` | `AUTHENTICATION_REQUIRED` | Thiếu / hết hạn Access JWT | Refresh token hoặc đăng nhập lại |
| `403` | `ACCESS_DENIED` | Sai vai trò; NCC đang bị `SUSPENDED` / chưa đổi mật khẩu lần đầu; hoặc truyền `bookingId` thuộc NCC khác (IDOR) | Xử lý quyền truy cập tương ứng |
| `404` | `NOT_FOUND` | Không tìm thấy `bookingId`, không tìm thấy `customerId`, hoặc không thấy hồ sơ NCC | Hiển thị thông báo không tìm thấy dữ liệu |

**Luồng xử lý**
1. Kiểm tra `ProviderAccountGuard.requireActive(providerId)` và tải `ProviderProfile`.
2. Kiểm tra có ít nhất `customerId` hoặc `bookingId`. Nếu có `bookingId`, xác minh đơn thuộc chính NCC (`403` nếu sai) và suy ra `targetCustomerId`.
3. Khóa bi quan dòng tài khoản khách hàng (`accountRepository.findByIdForUpdate(targetCustomerId)`) — dùng chung đúng khóa với `openCustomerConversation` của UC 13 để chống race condition tạo trùng phòng khi hai bên bấm mở chat cùng lúc.
4. Nếu đã có hội thoại `PROVIDER` của cặp `(targetCustomerId, providerId)` $\rightarrow$ trả về ngay (`created = false`, kể cả khi khách đang `SUSPENDED` để NCC đọc lịch sử). Nếu chưa có $\rightarrow$ kiểm tra khách `ACTIVE`, lưu mới và trả `created = true`.

**Lưu ý cho FE:**
- Từ trang Chi tiết đơn của NCC, chỉ cần gọi `POST /api/v1/provider/conversations` với `{ "bookingId": booking.id }` rồi chuyển sang `/provider/messages/{data.id}?bookingId={booking.id}` để giữ sẵn chip đính kèm đơn cho tin nhắn đầu tiên.

**Ví dụ cURL:**
```bash
curl -X POST "http://localhost:8080/api/v1/provider/conversations" \
  -H "Authorization: Bearer <PROVIDER_ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"bookingId": 10}'
```

---

### 4.2. Lấy danh sách hộp thư chat của Nhà cung cấp — `GET /api/v1/provider/conversations`

**Mô tả:** Lấy danh sách các cuộc hội thoại với Khách hàng của chính Nhà cung cấp đang đăng nhập, hỗ trợ tìm kiếm theo **tên hiển thị hoặc số điện thoại khách hàng**, lọc hội thoại chưa đọc và phân trang.  
**Auth:** Bearer token — role: `PROVIDER`  
**Nguồn:** `backend/src/main/java/com/homeservice/chat/controller/ProviderConversationController.java` $\rightarrow$ `getMyConversations()` · `ProviderChatService.java` $\rightarrow$ `getProviderConversations()`

**Query params**

| Tên | Kiểu | Bắt buộc | Mặc định | Mô tả |
| :--- | :--- | :---: | :---: | :--- |
| `keyword` | `string` | Không | `null` | Tìm kiếm gần đúng (không phân biệt hoa/thường) theo **`displayName` hoặc `phone`** của Khách hàng |
| `unreadOnly` | `boolean` | Không | `false` / `null` | Nếu `true`: chỉ lấy các cuộc hội thoại đang có ít nhất 1 tin nhắn chưa đọc từ Khách hàng |
| `page` | `integer` | Không | `0` | Chỉ số trang 0-based (`< 0` tự chuyển về `0`) |
| `size` | `integer` | Không | `20` | Kích thước trang (tối đa `50`; `> 50` tự giới hạn về `50`) |

**Response thành công** — `200 OK`

| Field (`data.items[]`) | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | Không | ID cuộc hội thoại |
| `type` | `string` (Enum) | Không | Luôn là `"PROVIDER"` |
| `counterpart` | `ConversationCounterpartResponse` | Không | Thông tin của Khách hàng đối phương (`accountType = "CUSTOMER"`) |
| `lastMessageId` | `number` (Long) | **Có** | ID tin nhắn gần nhất (`null` nếu chưa có tin nhắn) |
| `lastMessagePreview` | `string` | **Có** | Xem trước tin nhắn gần nhất, cắt tối đa **120 ký tự** kèm `"..."` (`null` nếu chưa có tin nhắn) |
| `lastMessageSenderId` | `number` (Long) | **Có** | ID tài khoản gửi tin nhắn gần nhất (`null` nếu chưa có tin nhắn) |
| `lastMessageSenderType` | `string` (Enum) | **Có** | `"CUSTOMER"` hoặc `"PROVIDER"` (`null` nếu chưa có tin nhắn) |
| `lastMessageAt` | `string` (ISO-8601 UTC) | **Có** | Thời điểm gửi tin nhắn gần nhất (`null` nếu chưa có tin nhắn) |
| `unreadCount` | `number` (Long) | Không | Số tin nhắn từ Khách hàng mà NCC chưa đọc (`>= 0`) |
| `canSendMessage` | `boolean` | Không | `true` nếu cả hai bên đang `ACTIVE` |
| `createdAt` | `string` (ISO-8601 UTC) | Không | Thời điểm tạo phòng chat |
| `updatedAt` | `string` (ISO-8601 UTC) | Không | Thời điểm hoạt động gần nhất (khóa sắp xếp giảm dần) |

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
          "accountId": 5,
          "accountType": "CUSTOMER",
          "displayName": "Trần Thị Mai",
          "businessName": null,
          "logoUrl": null,
          "city": null,
          "phone": "0933445566",
          "accountStatus": "ACTIVE",
          "isVisible": null
        },
        "lastMessageId": 106,
        "lastMessagePreview": "Sáng mai 9h anh mang thêm thang giúp em nhé!",
        "lastMessageSenderId": 5,
        "lastMessageSenderType": "CUSTOMER",
        "lastMessageAt": "2026-12-04T13:32:00Z",
        "unreadCount": 1,
        "canSendMessage": true,
        "createdAt": "2026-12-04T13:30:00Z",
        "updatedAt": "2026-12-04T13:32:00Z"
      }
    ],
    "page": 0,
    "size": 20,
    "totalElements": 1,
    "totalPages": 1
  },
  "timestamp": "2026-12-04T13:33:00Z"
}
```

**Response lỗi**

| HTTP | Error code | Khi nào xảy ra | FE nên làm gì |
| :---: | :--- | :--- | :--- |
| `400` | `BAD_REQUEST` | Sai kiểu query param (VD: `page=abc`) | Kiểm tra query params |
| `401` | `AUTHENTICATION_REQUIRED` | Thiếu / hết hạn Access JWT | Refresh token hoặc đăng nhập lại |
| `403` | `ACCESS_DENIED` | Không phải `PROVIDER` hoặc tài khoản NCC bị `SUSPENDED` / chưa đổi MK lần đầu | Kiểm tra trạng thái tài khoản NCC |

**Luồng xử lý**
1. Kiểm tra `ProviderAccountGuard.requireActive(providerId)`.
2. Lọc theo `type = PROVIDER` và `provider.accountId = providerId`, áp dụng `keyword` (`displayName` / `phone`) và `unreadOnly`.
3. Nạp batch tin nhắn gần nhất & batch `unreadCount` trong 2 câu SQL gom nhóm (không bị N+1 query).

**Lưu ý cho FE:**
- Khi `lastMessageSenderType === "PROVIDER"`, hiển thị tiền tố `"Bạn: "` trước `lastMessagePreview`.

**Ví dụ cURL:**
```bash
curl -X GET "http://localhost:8080/api/v1/provider/conversations?keyword=093344&unreadOnly=false&page=0&size=20" \
  -H "Authorization: Bearer <PROVIDER_ACCESS_TOKEN>"
```

---

### 4.3. Xem chi tiết một cuộc hội thoại — `GET /api/v1/provider/conversations/{id}`

**Mô tả:** Lấy thông tin chi tiết của một cuộc hội thoại `PROVIDER` thuộc chính Nhà cung cấp (kèm thông tin khách hàng, `unreadCount`, `canSendMessage`, `cannotSendReason`).  
**Auth:** Bearer token — role: `PROVIDER`  
**Nguồn:** `backend/src/main/java/com/homeservice/chat/controller/ProviderConversationController.java` $\rightarrow$ `getMyConversationDetail()` · `ProviderChatService.java` $\rightarrow$ `getProviderConversationDetail()`

**Path params**

| Tên | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | **Có** | ID cuộc hội thoại |

**Response thành công** — `200 OK`  
Trả về `StandardResponse<ConversationDetailResponse>` (cùng schema với mục 4.1; trường `created` luôn là `false`).

Ví dụ (khi tài khoản Khách hàng đã bị tạm khóa, NCC vẫn đọc lại được lịch sử nhưng không gửi thêm tin nhắn được):
```json
{
  "success": true,
  "message": "Lấy chi tiết cuộc trò chuyện thành công",
  "data": {
    "id": 12,
    "type": "PROVIDER",
    "created": false,
    "counterpart": {
      "accountId": 5,
      "accountType": "CUSTOMER",
      "displayName": "Trần Thị Mai",
      "businessName": null,
      "logoUrl": null,
      "city": null,
      "phone": "0933445566",
      "accountStatus": "SUSPENDED",
      "isVisible": null
    },
    "unreadCount": 0,
    "canSendMessage": false,
    "cannotSendReason": "Tài khoản khách hàng hiện không còn hoạt động, không thể gửi thêm tin nhắn.",
    "lastMessageAt": "2026-12-04T13:32:00Z",
    "createdAt": "2026-12-04T13:30:00Z",
    "updatedAt": "2026-12-04T13:32:00Z"
  },
  "timestamp": "2026-12-04T13:35:00Z"
}
```

**Response lỗi**

| HTTP | Error code | Khi nào xảy ra | FE nên làm gì |
| :---: | :--- | :--- | :--- |
| `401` | `AUTHENTICATION_REQUIRED` | Thiếu / hết hạn Access JWT | Refresh token hoặc đăng nhập lại |
| `403` | `ACCESS_DENIED` | Sai vai trò, NCC bị khóa, hoặc cố xem cuộc hội thoại của NCC khác (IDOR) | Quay về danh sách hộp thư NCC |
| `404` | `NOT_FOUND` | Không tìm thấy cuộc hội thoại hoặc truyền ID của hội thoại `SUPPORT` | Hiển thị không tìm thấy cuộc trò chuyện |

**Ví dụ cURL:**
```bash
curl -X GET "http://localhost:8080/api/v1/provider/conversations/12" \
  -H "Authorization: Bearer <PROVIDER_ACCESS_TOKEN>"
```

---

### 4.4. Lấy lịch sử tin nhắn (cursor & polling) — `GET /api/v1/provider/conversations/{id}/messages`

**Mô tả:** Lấy danh sách tin nhắn trong cuộc hội thoại giữa NCC và Khách hàng theo cơ chế cursor tải ngược (`beforeId`) hoặc polling tiến (`afterId`). Mảng `items` luôn sắp xếp tăng dần `id ASC`.  
**Auth:** Bearer token — role: `PROVIDER`  
**Nguồn:** `backend/src/main/java/com/homeservice/chat/controller/ProviderConversationController.java` $\rightarrow$ `getMyConversationMessages()` · `ProviderChatService.java` $\rightarrow$ `getProviderMessages()`

**Path params**

| Tên | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | **Có** | ID cuộc hội thoại |

**Query params**

| Tên | Kiểu | Bắt buộc | Mặc định | Mô tả |
| :--- | :--- | :---: | :---: | :--- |
| `beforeId` | `number` (Long) | Không | `null` | Lấy các tin nhắn cũ hơn (`id < beforeId`) khi cuộn lên đầu khung chat. **Không truyền cùng `afterId`.** |
| `afterId` | `number` (Long) | Không | `null` | Lấy các tin nhắn mới hơn (`id > afterId`) để bù tin sau khi reconnect WebSocket hoặc polling dự phòng. **Không truyền cùng `beforeId`.** |
| `limit` | `integer` | Không | `30` | Số lượng tin tối đa (`1..100`; `> 100` tự giới hạn về `100`, `<= 0` dùng `30`) |

**Response thành công** — `200 OK`

| Field (`data.*`) | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `conversationId` | `number` (Long) | Không | ID cuộc hội thoại |
| `complaintId` | `number` (Long) | **Có** | Luôn là `null` đối với chat `PROVIDER` |
| `canSendMessage` | `boolean` | Không | `true` nếu NCC được phép gửi tin nhắn mới |
| `hasMore` | `boolean` | Không | Còn trang tin nhắn tiếp theo hay không |
| `nextBeforeId` | `number` (Long) | **Có** | Cursor cho lần cuộn tải ngược tiếp theo (`null` nếu hết tin cũ hoặc đang dùng `afterId`) |
| `lastMessageId` | `number` (Long) | **Có** | ID tin nhắn mới nhất trong kết quả (hoặc giữ nguyên `afterId` nếu chưa có tin mới) |
| `items` | `MessageResponse[]` | Không | Mảng tin nhắn theo thứ tự `id ASC` (kèm `bookingId` & `bookingCode`) |

Ví dụ:
```json
{
  "success": true,
  "message": "Lấy lịch sử tin nhắn thành công",
  "data": {
    "conversationId": 12,
    "complaintId": null,
    "canSendMessage": true,
    "hasMore": false,
    "nextBeforeId": null,
    "lastMessageId": 107,
    "items": [
      {
        "id": 106,
        "conversationId": 12,
        "senderId": 5,
        "senderType": "CUSTOMER",
        "senderDisplayName": "Trần Thị Mai",
        "bookingId": 10,
        "bookingCode": "BK-202612-010",
        "body": "Sáng mai 9h anh mang thêm thang giúp em nhé!",
        "readAt": "2026-12-04T13:34:00Z",
        "createdAt": "2026-12-04T13:32:00Z"
      },
      {
        "id": 107,
        "conversationId": 12,
        "senderId": 2,
        "senderType": "PROVIDER",
        "senderDisplayName": "Trung Tâm Điện Lạnh Bách Khoa",
        "bookingId": 10,
        "bookingCode": "BK-202612-010",
        "body": "Dạ vâng chị, bên em đã chuẩn bị sẵn thang và vật tư rồi ạ!",
        "readAt": null,
        "createdAt": "2026-12-04T13:35:00Z"
      }
    ]
  },
  "timestamp": "2026-12-04T13:36:00Z"
}
```

**Response lỗi**

| HTTP | Error code | Khi nào xảy ra | FE nên làm gì |
| :---: | :--- | :--- | :--- |
| `400` | `BUSINESS_ERROR` | Truyền đồng thời cả `beforeId` và `afterId` | Chỉ truyền 1 trong 2 tham số |
| `401` | `AUTHENTICATION_REQUIRED` | Thiếu / hết hạn Access JWT | Refresh token hoặc đăng nhập lại |
| `403` | `ACCESS_DENIED` | Sai vai trò, NCC bị khóa, hoặc xem tin nhắn phòng chat của NCC khác | Quay về hộp thư |
| `404` | `NOT_FOUND` | Không tìm thấy cuộc hội thoại hoặc là phòng `SUPPORT` | Báo không tìm thấy |

**Ví dụ cURL:**
```bash
curl -X GET "http://localhost:8080/api/v1/provider/conversations/12/messages?limit=30" \
  -H "Authorization: Bearer <PROVIDER_ACCESS_TOKEN>"
```

---

### 4.5. Gửi tin nhắn văn bản tới Khách hàng — `POST /api/v1/provider/conversations/{id}/messages`

**Mô tả:** Nhà cung cấp gửi một tin nhắn văn bản vào cuộc hội thoại với Khách hàng, tùy chọn đính kèm `bookingId` thuộc đúng cặp Khách–NCC. Sau khi DB commit thành công, backend tự động đẩy sự kiện `MESSAGE_CREATED` qua WebSocket `/user/queue/messages` tới cả Khách hàng và Nhà cung cấp.  
**Auth:** Bearer token — role: `PROVIDER`  
**Nguồn:** `backend/src/main/java/com/homeservice/chat/controller/ProviderConversationController.java` $\rightarrow$ `sendMyConversationMessage()` · `ProviderChatService.java` $\rightarrow$ `sendProviderMessage()`

**Path params**

| Tên | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | **Có** | ID cuộc hội thoại |

**Request body** (`application/json`)

| Field | Kiểu | Bắt buộc | Ràng buộc | Mô tả |
| :--- | :--- | :---: | :--- | :--- |
| `body` | `string` | **Có** | `@NotBlank`, `@Size(min = 1, max = 2000)` *(server tự `trim()` trước khi kiểm tra & lưu)* | Nội dung tin nhắn văn bản |
| `bookingId` | `number` (Long) | Không | Nullable | ID đơn đặt lịch gắn kèm (phải thuộc chính NCC này **và** thuộc đúng Khách hàng của cuộc hội thoại) |

Ví dụ:
```json
{
  "body": "Dạ vâng chị, bên em đã chuẩn bị sẵn thang và vật tư rồi ạ!",
  "bookingId": 10
}
```

**Response thành công** — `201 Created`  
Trả về `StandardResponse<MessageResponse>` (xem chi tiết các trường tại mục 7.1).

Ví dụ:
```json
{
  "success": true,
  "message": "Gửi tin nhắn thành công",
  "data": {
    "id": 107,
    "conversationId": 12,
    "senderId": 2,
    "senderType": "PROVIDER",
    "senderDisplayName": "Trung Tâm Điện Lạnh Bách Khoa",
    "bookingId": 10,
    "bookingCode": "BK-202612-010",
    "body": "Dạ vâng chị, bên em đã chuẩn bị sẵn thang và vật tư rồi ạ!",
    "readAt": null,
    "createdAt": "2026-12-04T13:35:00Z"
  },
  "timestamp": "2026-12-04T13:35:00Z"
}
```

**Response lỗi**

| HTTP | Error code | Khi nào xảy ra | FE nên làm gì |
| :---: | :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR` | `body` rỗng/toàn khoảng trắng hoặc vượt quá `2000` ký tự | Hiển thị lỗi ngay dưới ô nhập tin nhắn |
| `400` | `BUSINESS_ERROR` | Tài khoản Khách hàng hiện không còn hoạt động (`SUSPENDED` / `PENDING_EMAIL`); hoặc `bookingId` thuộc NCC này nhưng của khách hàng khác | Hiển thị thông báo `message`; nếu khách bị khóa thì cập nhật lại `canSendMessage = false` |
| `401` | `AUTHENTICATION_REQUIRED` | Thiếu / hết hạn Access JWT | Refresh token rồi thử gửi lại |
| `403` | `ACCESS_DENIED` | Sai vai trò, NCC bị `SUSPENDED` / chưa đổi MK lần đầu, gửi vào phòng chat của NCC khác, hoặc đính kèm `bookingId` của NCC khác | Xử lý quyền truy cập tương ứng |
| `404` | `NOT_FOUND` | Không tìm thấy cuộc hội thoại (`PROVIDER`) hoặc không tìm thấy `bookingId` | Hiển thị lỗi không tìm thấy |

**Luồng xử lý**
1. Kiểm tra `ProviderAccountGuard.requireActive(providerId)` và `trim()` `body` (`1..2000` ký tự).
2. Khóa bi quan dòng `conversation` (`findByIdForUpdate`), kiểm tra `type == PROVIDER` và đúng `provider.accountId == providerId`.
3. Kiểm tra `evaluateSendability` (cả hai bên đang `ACTIVE`; `isVisible = false` của NCC **không** chặn gửi tin).
4. Xác thực `bookingId` (nếu có) thuộc đúng cặp `(conversation.customer, providerId)`.
5. Lưu `Message(readAt = null)`, cập nhật `conversation.updatedAt = now`.
6. **Side effect (`AFTER_COMMIT`):** Phát `ChatMessageCreatedEvent` đẩy `ChatRealtimeMessageEvent` tới `/user/queue/messages` của **cả `customerId` và `providerId`**.

**Lưu ý cho FE:**
- **Bắt buộc dedupe theo `message.id`:** Tương tự phía Khách hàng, NCC cũng sẽ nhận được chính tin nhắn mình vừa gửi qua cả response `201 Created` lẫn frame WebSocket `/user/queue/messages` (phục vụ đồng bộ nhiều tab). Luôn kiểm tra trùng `message.id` trước khi append vào mảng hiển thị.

**Ví dụ cURL:**
```bash
curl -X POST "http://localhost:8080/api/v1/provider/conversations/12/messages" \
  -H "Authorization: Bearer <PROVIDER_ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"body": "Dạ vâng chị, bên em đã chuẩn bị sẵn thang và vật tư rồi ạ!", "bookingId": 10}'
```

---

### 4.6. Đánh dấu đã đọc tin nhắn từ Khách hàng — `POST /api/v1/provider/conversations/{id}/read`

**Mô tả:** Đánh dấu đã đọc toàn bộ tin nhắn chưa đọc từ phía Khách hàng (`sender_id <> providerId AND read_at IS NULL`) trong cuộc hội thoại. Thao tác có tính idempotent và vẫn hoạt động bình thường kể cả khi tài khoản Khách hàng đã bị `SUSPENDED` để NCC xóa badge chưa đọc trên hộp thư.  
**Auth:** Bearer token — role: `PROVIDER`  
**Nguồn:** `backend/src/main/java/com/homeservice/chat/controller/ProviderConversationController.java` $\rightarrow$ `markMyConversationRead()` · `ProviderChatService.java` $\rightarrow$ `markProviderConversationRead()`

**Path params**

| Tên | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | **Có** | ID cuộc hội thoại |

**Request body:** Không có body.

**Response thành công** — `200 OK`

| Field (`data.*`) | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `conversationId` | `number` (Long) | Không | ID cuộc hội thoại |
| `markedCount` | `integer` | Không | Số tin nhắn của Khách hàng vừa được chuyển sang đã đọc (`0` nếu không còn tin chưa đọc) |
| `readAt` | `string` (ISO-8601 UTC) | Không | Thời điểm đánh dấu đã đọc |

Ví dụ:
```json
{
  "success": true,
  "message": "Đánh dấu đã đọc tin nhắn thành công",
  "data": {
    "conversationId": 12,
    "markedCount": 1,
    "readAt": "2026-12-04T13:34:00Z"
  },
  "timestamp": "2026-12-04T13:34:00Z"
}
```

**Response lỗi**

| HTTP | Error code | Khi nào xảy ra | FE nên làm gì |
| :---: | :--- | :--- | :--- |
| `401` | `AUTHENTICATION_REQUIRED` | Thiếu / hết hạn Access JWT | Refresh token hoặc đăng nhập lại |
| `403` | `ACCESS_DENIED` | Sai vai trò, NCC bị khóa, hoặc đánh dấu đọc phòng chat của NCC khác | Bỏ qua / quay về hộp thư |
| `404` | `NOT_FOUND` | Không tìm thấy cuộc hội thoại hoặc là phòng `SUPPORT` | Báo không tìm thấy |

**Luồng xử lý**
1. Kiểm tra `ProviderAccountGuard.requireActive(providerId)`, `type == PROVIDER` và quyền sở hữu của NCC.
2. Cập nhật `read_at = CASE WHEN :now >= created_at THEN :now ELSE created_at END` cho toàn bộ tin chưa đọc của Khách hàng trong phòng (không bao giờ chạm tới các tin do chính NCC gửi).
3. **Side effect (`AFTER_COMMIT`):** Khi `markedCount > 0`, đẩy `ChatReadReceiptEvent` (`readerType = "PROVIDER"`, `readerAccountId = providerId`) tới `/user/queue/read-receipts` của **cả Khách hàng (hiển thị "Đã xem" bên màn khách) và các tab khác của NCC (xóa badge `unreadCount`)**.

**Ví dụ cURL:**
```bash
curl -X POST "http://localhost:8080/api/v1/provider/conversations/12/read" \
  -H "Authorization: Bearer <PROVIDER_ACCESS_TOKEN>"
```

---

## 5. Đặc tả WebSocket / STOMP Realtime (`/ws`) cho phía Nhà cung cấp

### 5.1. Thông số kết nối & Bảo mật

**Nguồn:** `WebSocketConfig.java` · `StompJwtAuthChannelInterceptor.java` · `ChatRealtimeBroadcaster.java`

| Thuộc tính | Giá trị thực tế trong code | Lưu ý tích hợp cho Minh (Provider & Admin Portal) |
| :--- | :--- | :--- |
| **Endpoint URL** | `ws://localhost:8080/ws` *(prod: `wss://<domain>/ws`)* | **Native WebSocket thuần** (không dùng SockJS). Truyền thẳng vào `brokerURL` của `@stomp/stompjs`. |
| **Origin kiểm duyệt** | `app.security.allowed-origins` (`http://localhost:5173`) | Phải khớp origin cấu hình của FE. |
| **Xác thực (`CONNECT`)** | STOMP header `Authorization: Bearer <providerAccessToken>` | Không đặt JWT trên query string. Tài khoản NCC phải `ACTIVE` **và** `mustChangePassword = false` (nếu chưa đổi MK lần đầu, STOMP `CONNECT` sẽ bị từ chối ngay). |
| **Kênh `SUBSCRIBE` hợp lệ** | 1. `/user/queue/messages`<br>2. `/user/queue/read-receipts` | Whitelist cứng 2 kênh này. Mọi kênh khác bị từ chối với STOMP `ERROR`. *(Ở khu vực Admin UC 33, Minh cũng dùng chính `/user/queue/messages` này để nhận tin `conversationType = "SUPPORT"`!)* |
| **Lệnh `SEND` từ client** | **Bị chặn 100%** | Luôn gửi tin và đánh dấu đọc qua REST API (`POST .../messages`, `POST .../read`). |

### 5.2. Danh sách User Queue & Hợp đồng Payload

#### Kênh 1: `/user/queue/messages` (`ChatRealtimeMessageEvent`)
Khi Khách hàng nhắn cho NCC (UC 13) hoặc chính NCC nhắn từ tab khác (UC 24):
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
    "createdAt": "2026-12-04T13:32:00Z"
  }
}
```

#### Kênh 2: `/user/queue/read-receipts` (`ChatReadReceiptEvent`)
Khi Khách hàng mở đọc tin nhắn của NCC (`readerType = "CUSTOMER"`) hoặc chính NCC đánh dấu đọc ở tab khác (`readerType = "PROVIDER"`):
```json
{
  "eventType": "MESSAGES_READ",
  "conversationType": "PROVIDER",
  "conversationId": 12,
  "readerAccountId": 5,
  "readerType": "CUSTOMER",
  "markedCount": 1,
  "readAt": "2026-12-04T13:38:00Z"
}
```

### 5.3. Mẫu code tích hợp Frontend (`@stomp/stompjs`)

> Minh có thể import trực tiếp hàm `createChatStompClient` dùng chung với TLam (xem mục 5.3 tại `tai_lieu_api/UC13_KHACH_CHAT_VOI_NCC.md`). Dưới đây là mẫu gắn vào Provider Layout / Store:

```ts
// Ví dụ xử lý callback trong Provider Chat Store (Khu vực NCC)
const stompClient = createChatStompClient({
  wsUrl: import.meta.env.VITE_WS_URL ?? 'ws://localhost:8080/ws',
  getAccessToken: () => authStore.getValidAccessToken(), // Tự gọi /api/auth/refresh nếu hết hạn

  onMessageCreated: (event) => {
    if (event.conversationType !== 'PROVIDER') return;

    // 1. Nếu đang mở đúng phòng chat này: upsert theo event.message.id (chống trùng với POST 201)
    providerChatStore.upsertMessage(event.conversationId, event.message);

    // 2. Đẩy hội thoại lên đầu sidebar hộp thư NCC
    const exists = providerChatStore.hasConversation(event.conversationId);
    if (!exists) {
      // Khách hàng mới vừa nhắn lần đầu -> tải lại trang 0 hộp thư để lấy đủ counterpart khách
      providerChatStore.fetchInbox({ page: 0, size: 20 });
      return;
    }

    const isFromCustomer = event.message.senderId !== authStore.currentAccountId;
    const isViewingThisRoom =
      providerChatStore.activeConversationId === event.conversationId &&
      document.visibilityState === 'visible';

    providerChatStore.bumpConversationOnNewMessage(event, {
      incrementUnread: isFromCustomer && !isViewingThisRoom,
    });

    // Nếu NCC đang mở sẵn phòng này -> tự động đánh dấu đã đọc (debounce 300ms)
    if (isFromCustomer && isViewingThisRoom) {
      providerChatStore.debouncedMarkRead(event.conversationId);
    }
  },

  onMessagesRead: (event) => {
    if (event.conversationType !== 'PROVIDER') return;

    if (event.readerAccountId === authStore.currentAccountId) {
      // NCC vừa đọc ở một tab khác -> xóa badge unread ở tab này
      providerChatStore.clearUnreadCount(event.conversationId);
    } else {
      // Khách hàng vừa xem tin của NCC -> cập nhật readAt để hiện chữ "Đã xem"
      providerChatStore.markOutgoingMessagesSeen(event.conversationId, event.readAt);
    }
  },

  onReconnected: () => {
    // Bù tin nhắn bị lỡ lúc rớt mạng
    providerChatStore.syncMissedMessagesAfterReconnect();
  },
});

stompClient.activate();
```

---

## 6. Luồng nghiệp vụ liên API

### 6.1. Luồng NCC mở chat từ Đơn được giao (UC 40 $\rightarrow$ UC 24) và trao đổi hai chiều

```mermaid
sequenceDiagram
    actor NCC as Nhà cung cấp (FE)
    participant REST as REST API (/api/v1/provider/conversations)
    participant WS as STOMP Broker (/ws)
    actor KH as Khách hàng (FE)

    Note over NCC,WS: Sau khi đăng nhập NCC (mustChangePassword = false), kết nối /ws
    NCC->>WS: STOMP CONNECT (Authorization: Bearer <providerJwt>)
    NCC->>WS: SUBSCRIBE /user/queue/messages & /user/queue/read-receipts

    Note over NCC: Từ trang Chi tiết đơn #10, NCC bấm "Nhắn tin cho khách"
    NCC->>REST: POST /api/v1/provider/conversations { bookingId: 10 }
    REST-->>NCC: 200 OK { id: 12, created, counterpart (CUSTOMER), unreadCount }

    NCC->>REST: GET /api/v1/provider/conversations/12/messages?limit=30
    REST-->>NCC: 200 OK { items (ASC), hasMore, nextBeforeId, lastMessageId }

    opt unreadCount > 0
        NCC->>REST: POST /api/v1/provider/conversations/12/read
        REST-->>NCC: 200 OK { markedCount, readAt }
        WS-->>KH: /user/queue/read-receipts (hiển thị "Đã xem" bên màn Khách)
    end

    NCC->>REST: POST /api/v1/provider/conversations/12/messages { body, bookingId: 10 }
    REST-->>NCC: 201 Created { id: 107, senderType: "PROVIDER", bookingCode: "BK-202612-010" }
    WS-->>KH: /user/queue/messages (MESSAGE_CREATED đẩy tức thì sang màn Khách)
    WS-->>NCC: /user/queue/messages (đồng bộ đa tab — FE dedupe theo message.id)
```

---

## 7. Data models & Enum

### 7.1. Schema dùng chung

#### `ConversationCounterpartResponse` (khi Nhà cung cấp xem Khách hàng)
| Field | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `accountId` | `number` (Long) | Không | ID tài khoản của Khách hàng (`customer.id`) |
| `accountType` | `AccountType` | Không | Luôn là `"CUSTOMER"` |
| `displayName` | `string` | Không | Họ tên hiển thị của Khách hàng |
| `businessName` | `string` | **Có** | Luôn là `null` khi đối phương là `CUSTOMER` |
| `logoUrl` | `string` | **Có** | Luôn là `null` khi đối phương là `CUSTOMER` |
| `city` | `string` | **Có** | Luôn là `null` khi đối phương là `CUSTOMER` |
| `phone` | `string` | **Có** | Số điện thoại liên hệ của Khách hàng (phục vụ trao đổi/gọi xác nhận lịch) |
| `accountStatus` | `AccountStatus` | **Có** | Trạng thái tài khoản khách (`ACTIVE`, `SUSPENDED`, `PENDING_EMAIL`) |
| `isVisible` | `boolean` | **Có** | Luôn là `null` khi đối phương là `CUSTOMER` |

#### `MessageResponse`
| Field | Kiểu | Nullable | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `number` (Long) | Không | ID tin nhắn |
| `conversationId` | `number` (Long) | Không | ID cuộc hội thoại |
| `senderId` | `number` (Long) | Không | ID tài khoản người gửi |
| `senderType` | `AccountType` | Không | `"PROVIDER"` hoặc `"CUSTOMER"` |
| `senderDisplayName` | `string` | Không | Tên hiển thị người gửi |
| `bookingId` | `number` (Long) | **Có** | ID đơn đặt lịch gắn kèm (`null` nếu tin nhắn thường) |
| `bookingCode` | `string` | **Có** | Mã đơn đặt lịch (VD: `BK-202612-010`), `null` nếu không gắn đơn |
| `body` | `string` | Không | Nội dung văn bản tin nhắn (`1..2000` ký tự) |
| `readAt` | `string` (ISO-8601 UTC) | **Có** | Thời điểm đối phương đã đọc (`null` = chưa đọc) |
| `createdAt` | `string` (ISO-8601 UTC) | Không | Thời điểm gửi tin nhắn |

### 7.2. Bảng Enum

| Enum | Các giá trị | Ý nghĩa trong UC 24 |
| :--- | :--- | :--- |
| `ConversationType` | `PROVIDER`, `SUPPORT` | Hộp thư NCC chỉ làm việc với `PROVIDER` |
| `AccountType` | `CUSTOMER`, `PROVIDER`, `ADMIN` | Vai trò người gửi tin / đối phương |
| `AccountStatus` | `PENDING_EMAIL`, `ACTIVE`, `SUSPENDED` | Nếu khách `SUSPENDED` $\rightarrow$ `canSendMessage = false` |

---

## 8. Lưu ý tích hợp cho Frontend

1. **Chỉ kích hoạt kết nối `/ws` sau khi NCC đã đổi mật khẩu lần đầu:**
   - Khi NCC vừa đăng nhập bằng mật khẩu tạm (`mustChangePassword: true`), hệ thống chỉ cấp `passwordChangeToken` (chưa cấp `accessToken`). Chỉ khởi tạo `stompClient.activate()` sau khi NCC đã có `accessToken` chính thức (`mustChangePassword === false`).
2. **Dùng chung kết nối `/ws` cho cả Khu vực Admin (UC 33) của Minh:**
   - Ở Khu vực Admin (`UC33_ADMIN_XU_LY_KHIEU_NAI.md`), Minh cũng có thể gắn chính `createChatStompClient` này với `adminAccessToken`: mỗi khi khách hàng gửi tin mới vào khiếu nại mà Admin đang phụ trách (hoặc Admin gửi phản hồi), server tự động đẩy `ChatRealtimeMessageEvent` với `conversationType: "SUPPORT"` và `complaintId` xuống `/user/queue/messages`!
3. **Nút điều hướng nhanh từ thẻ `bookingCode` trong bong bóng chat:**
   - Khi `message.bookingId !== null`, FE bên màn NCC nên cho phép bấm vào chip `message.bookingCode` để mở nhanh drawer/trang Chi tiết đơn được giao (`/provider/bookings/{message.bookingId}` — UC 40).
4. **Xử lý khi Khách hàng bị khóa tài khoản (`canSendMessage === false`):**
   - Khóa thanh nhập tin nhắn, hiển thị nguyên văn `cannotSendReason` từ API, nhưng vẫn cho phép NCC cuộn đọc lịch sử cũ và tự xóa badge chưa đọc qua `POST /{id}/read`.
5. **Tổng số tin chưa đọc trên Sidebar menu "Tin nhắn" của NCC:**
   - FE có thể tính nhanh tổng badge từ danh sách hộp thư đang tải và cập nhật tăng/giảm tức thời theo 2 kênh WebSocket `/user/queue/messages` & `/user/queue/read-receipts`.

---

## 9. Điểm cần xác nhận

1. **Hành vi `lastMessageAt` giữa Danh sách và Chi tiết:**
   - Giống hệt UC 13 (`ConversationMapper.java` dòng 38 vs dòng 75): trong `GET /api/v1/provider/conversations`, `lastMessageAt` là `null` nếu phòng mới tạo chưa có tin nhắn nào; còn trong `POST /api/v1/provider/conversations` và `GET /api/v1/provider/conversations/{id}`, `lastMessageAt` map từ `conversation.updatedAt` (không `null`). FE nên kiểm tra `messages.items.length === 0` để hiển thị empty state của khung chat.
2. **Hiển thị số điện thoại Khách hàng trong `counterpart.phone`:**
   - `ConversationMapper.java` (dòng 137) hiện trả `customer.getPhone()` trực tiếp trong `counterpart.phone` cho NCC (nhất quán với việc NCC xem thông tin liên hệ trên đơn được giao ở UC 40). Một số tài khoản khách mới đăng ký chưa cập nhật SĐT có thể có `phone = null`, FE cần xử lý fallback hiển thị phù hợp.
3. **Phạm vi nội dung tin nhắn:**
   - Hiện hỗ trợ văn bản thuần `1..2000` ký tự và tham chiếu `bookingId`, chưa có upload ảnh/tệp đính kèm trong chat.

---

## 10. Changelog

| Phiên bản | Ngày | Nội dung thay đổi |
| :---: | :---: | :--- |
| `1.0.0` | 04/12/2026 | Phát hành tài liệu bàn giao đầy đủ 6 REST API UC 24 (Nhà cung cấp chat với Khách hàng — hỗ trợ mở chat không bắt buộc `bookingId`) và hướng dẫn kết nối WebSocket/STOMP `/ws` hai chiều. |
