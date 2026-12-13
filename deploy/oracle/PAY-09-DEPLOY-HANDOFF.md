# Bàn giao triển khai PAY-09 — Hoàn tiền khách hàng (UC50)

Tài liệu dành cho người triển khai Nestify lên Oracle VPS bằng workflow `.github/workflows/deploy.yml`. Bản PAY-09 đã được đưa lên main tại commit `382849b` (commit chức năng: `a1603c6`).

## 1. Việc cần chuẩn bị trước khi deploy

PAY-09 bổ sung lưu tài khoản ngân hàng của khách và quy trình admin ghi nhận hoàn tiền thủ công. Người deploy cần làm đủ hai việc:

1. Cấp `BANK_ACCOUNT_ENCRYPTION_KEY` trong file `.env` trên VPS và giữ khóa ổn định.
2. Áp dụng [SQL PAY-09](../../backend/src/main/resources/db/manual/add_refund_constraints.sql) vào database hiện có.

**Workflow hiện tại không tự bổ sung khóa vào `.env` và không tự chạy SQL này.** Script `deploy.ps1` chỉ sinh khóa khi tạo `.env` lần đầu; VPS đã có `.env` phải được cập nhật riêng.

Nếu thiếu biến khóa, Docker Compose sẽ dừng với lỗi `BANK_ACCOUNT_ENCRYPTION_KEY is required`. Backend chạy profile `prod` cũng từ chối khóa không hợp lệ hoặc khóa mặc định dev/test, kể cả khi `PAYMENT_ENABLED=false`.

Chỉ tiếp tục triển khai sau khi hoàn tất các bước dưới đây. Thực hiện trong cửa sổ bảo trì, tránh thao tác ghi vào các giao dịch hoàn tiền và tránh có job deploy khác đang chạy đồng thời.

## 2. Kiểm tra và sao lưu trên VPS

Đăng nhập bằng tài khoản SSH mà workflow sử dụng. Thư mục mặc định là `$HOME/nestify`; các container theo cấu hình hiện tại là `nestify-postgres`, `nestify-backend` và `nestify-web`.

Các lệnh bên dưới chạy trên VPS, trong cùng phiên shell. Nếu hệ thống thực tế dùng tên container hoặc thư mục khác thì đối chiếu lại trước khi chạy.

```bash
set -euo pipefail
cd "$HOME/nestify"
test -f .env
docker ps --filter name=nestify

umask 077
pay09_stamp=$(date +%Y%m%d-%H%M%S)
pay09_backup_dir="$HOME/nestify-backups/pay09-$pay09_stamp"
mkdir -p "$pay09_backup_dir"
cp .env "$pay09_backup_dir/env.before-pay09"

docker exec nestify-postgres sh -c \
  'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > "$pay09_backup_dir/database.dump"
test -s "$pay09_backup_dir/database.dump"
```

Chỉ tiếp tục nếu lệnh sao lưu thành công. Giữ bản sao lưu ngoài thư mục frontend `dist/`, không đưa `.env`, khóa hoặc bản sao database lên Git.

## 3. Bổ sung khóa mã hóa tài khoản

Kiểm tra `.env` bằng trình soạn thảo, không in toàn bộ file ra log CI hoặc gửi khóa qua chat.

- Nếu đã có khóa hợp lệ và hệ thống đã dùng khóa đó: **giữ nguyên**, không tạo lại.
- Nếu đã có dữ liệu tài khoản ngân hàng được mã hóa nhưng không tìm thấy khóa: dừng và khôi phục đúng khóa đang dùng, không sinh khóa khác để thay thế.
- Với lần triển khai PAY-09 đầu tiên, khi chưa có dữ liệu tài khoản mã hóa: sinh khóa ngẫu nhiên 32 byte bằng `openssl rand -base64 32`, rồi lưu giá trị Base64 vào biến `BANK_ACCOUNT_ENCRYPTION_KEY`.

Có thể dùng đoạn sau cho lần cài đầu. Đoạn này chỉ thêm biến nếu chưa có dòng khai báo, không ghi đè khóa đã tồn tại và không in khóa ra màn hình:

```bash
set +x
cd "$HOME/nestify"
test -f .env
chmod 600 .env
if grep -Eq '^[[:space:]]*(export[[:space:]]+)?BANK_ACCOUNT_ENCRYPTION_KEY([[:space:]]*=|[[:space:]]*$)' .env; then
  printf '%s\n' 'Biến đã được khai báo. Kiểm tra giá trị trong .env; không tự thay khóa.'
else
  pay09_bank_key=$(openssl rand -base64 32)
  printf '\nBANK_ACCOUNT_ENCRYPTION_KEY=%s\n' "$pay09_bank_key" >> .env
  unset pay09_bank_key
fi
chmod 600 .env
```

Nếu dòng khai báo đã có nhưng giá trị trống, cần điền khóa theo điều kiện ở trên; đoạn lệnh không tự thay giá trị trống. Không bật shell tracing (`set -x`) khi thao tác với khóa.

**Khóa phải được giữ nguyên giữa các lần restart/deploy và giống nhau giữa các instance backend dùng chung database.** Đổi hoặc mất khóa sẽ khiến số tài khoản và snapshot đã mã hóa không giải mã được. Sau khi cấu hình, sao lưu `.env` có khóa vào nơi lưu bí mật được quản lý cùng bản sao database:

```bash
cp .env "$pay09_backup_dir/env.with-pay09-key"
chmod 600 "$pay09_backup_dir/env.with-pay09-key"
```

Khóa cần nằm trong `.env` của VPS. Chỉ tạo GitHub Secret cùng tên chưa đủ vì workflow hiện chưa truyền secret đó xuống VPS.

## 4. Cập nhật database

Lấy file `backend/src/main/resources/db/manual/add_refund_constraints.sql` từ đúng phiên bản code cần triển khai, rồi chép lên VPS tại `$HOME/nestify/add_refund_constraints.sql` bằng kênh chuyển file đang sử dụng.

**Release bundle hiện tại không chứa SQL này**: workflow chỉ đóng gói cấu hình Compose, nginx và frontend `dist/`.

File SQL bổ sung:

- Bảng `booking_refund_accounts` chứa tài khoản nhận hoàn, với số tài khoản được mã hóa.
- Bốn cột trên `refunds`: `bank_name_snapshot`, `bank_account_number_encrypted_snapshot`, `bank_account_holder_name_snapshot`, `failure_code`.
- Các check constraint và index, gồm unique index chặn nhiều lệnh `PENDING/UNKNOWN` trên cùng giao dịch thu.

`DDL_AUTO=validate` yêu cầu schema đã sẵn sàng trước khi backend khởi động. `DDL_AUTO=update` cũng không thay thế bước SQL này: JPA không khai báo partial unique index chặn nhiều lệnh hoàn đang mở.

Chạy SQL sau khi đã sao lưu DB:

```bash
test -s "$HOME/nestify/add_refund_constraints.sql"
docker exec -i nestify-postgres sh -c \
  'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' \
  < "$HOME/nestify/add_refund_constraints.sql"
```

File đã có `BEGIN/COMMIT`; `ON_ERROR_STOP=1` làm lệnh trả lỗi và dừng nếu có lỗi SQL. Chỉ tiếp tục khi chạy thành công và kết thúc bằng `COMMIT`.

Nếu báo dữ liệu cũ vi phạm ràng buộc, nhiều lệnh hoàn đang mở hoặc trùng mã chuyển khoản, dừng triển khai và gửi thông tin lỗi cho người phụ trách backend để đối soát. Không xóa lịch sử hoàn tiền hoặc bỏ ràng buộc để ép SQL chạy qua.

Kiểm tra bảng và hai unique index chính, không đọc số tài khoản của khách:

```bash
docker exec -i nestify-postgres sh -c \
  'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
SELECT to_regclass('public.booking_refund_accounts') AS refund_account_table;
SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename = 'refunds'
  AND indexname IN (
    'uk_refunds_processor_external_refund_id',
    'uk_refunds_one_open_per_payment_tx'
  );
SQL
```

Kết quả cần có bảng `booking_refund_accounts`, hai index nêu trên và điều kiện `PENDING/UNKNOWN` trên index `uk_refunds_one_open_per_payment_tx`. Ví dụ dùng schema mặc định `public`; nếu VPS dùng schema riêng thì điều chỉnh truy vấn theo cấu hình thực tế.

## 5. Chạy lại CI/CD và kiểm tra sau triển khai

Sau khi khóa và database đã sẵn sàng:

1. Mở GitHub Actions, chọn workflow **CI/CD — Build, Test & Deploy Nestify** của phiên bản PAY-09 cần triển khai.
2. Nếu lần deploy trước thất bại vì thiếu khóa/schema, chạy lại các job thất bại. Nếu artifact frontend đã hết hạn, cần chạy lại cả workflow để tạo artifact mới.
3. Kiểm tra các job verify, build image và deploy thành công. Job SSH deploy chỉ chạy khi GitHub Secrets cho VPS đã được cấu hình.

Khi Compose mới đã có trên VPS, có thể kiểm tra cấu hình mà không in toàn bộ giá trị bí mật:

```bash
cd "$HOME/nestify"
docker compose --env-file .env -f docker-compose.yml config --quiet
docker ps --filter name=nestify
docker logs --tail 100 nestify-backend
docker exec nestify-backend wget -qO- http://127.0.0.1:8080/api/health
```

Backend cần ở trạng thái healthy, endpoint health trả `status: ok`, log không có lỗi khóa mã hóa hoặc schema. Workflow cũng đợi health check tối đa khoảng 5 phút.

Kiểm tra chức năng bằng dữ liệu test được duyệt và đúng tài khoản:

- Customer đọc lịch sử của đơn: chỉ thấy số tài khoản đã che.
- Nếu đã có tài khoản nhận hoàn, admin mở chi tiết tương ứng: đọc được số tài khoản đầy đủ, không có lỗi giải mã.
- Không ghi nhận hoàn thành công chỉ để thử deploy; thao tác đó cần có chuyển khoản thực tế và chứng từ đúng quy trình.

`frontend-playground` chỉ phục vụ test cục bộ, không nằm trong release production. Không kỳ vọng các màn playground xuất hiện trên website sau deploy; đối chiếu thêm [API UC50](../../tai_lieu_api/UC50_HOAN_TIEN_KHACH_HANG.md).

## 6. Nhận diện lỗi thường gặp

| Dấu hiệu | Cần kiểm tra |
| --- | --- |
| `BANK_ACCOUNT_ENCRYPTION_KEY is required` | `.env` VPS chưa có biến hoặc giá trị đang trống; Compose chưa chạy được. |
| Khóa không phải Base64 / dưới 32 byte / đang dùng khóa dev | Cấu hình lại bằng khóa production hợp lệ. Nếu đã có dữ liệu mã hóa, phải khôi phục đúng khóa cũ. |
| Backend báo thiếu bảng/cột | SQL chưa được áp dụng vào đúng database/schema. |
| SQL báo nhiều lệnh mở hoặc trùng mã hoàn | Dữ liệu cũ cần được đối soát, không sửa/xóa tùy tiện để bỏ lỗi. |
| `Không thể giải mã số tài khoản` | Khóa khác khóa đã mã hóa dữ liệu hoặc ciphertext không hợp lệ; giữ dữ liệu và kiểm tra khóa/bản sao lưu. |
| Không tải được artifact frontend khi chạy lại job | Chạy lại workflow để tạo artifact mới. |

Nếu cần quay lại phiên bản ứng dụng trước, thống nhất phương án với người phụ trách backend. Giữ nguyên khóa, bản sao lưu và volume database; không xóa bảng/cột mới, không chạy `docker compose down -v` và không tự khôi phục đè database đang có giao dịch mới.

## 7. Nội dung cần báo lại sau deploy

- Commit/image thực tế đã triển khai và đường dẫn workflow run.
- Đã cấu hình khóa production, đã lưu bản sao khóa an toàn; **không gửi giá trị khóa**.
- Kết quả áp SQL và kiểm tra unique index.
- Kết quả health check và kiểm tra API sau triển khai.

Tài liệu này được soạn từ mã nguồn và cấu hình trong repository; chưa kiểm chứng `.env`, schema hoặc trạng thái triển khai thực tế trên VPS.
