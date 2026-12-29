# Tiệm bánh

Web app quản lý tiệm bánh chuối: nhập lô, giá vốn FIFO, bán, kho, thanh toán payOS. Next.js + Supabase, một admin.

## Chạy lần đầu

1. **Tạo dự án Supabase.** Authentication > Sign In / Providers: tắt "Allow new users to sign up".
2. **Tạo user admin duy nhất:** Authentication > Users > Add user (email + mật khẩu, tick auto confirm). Copy `User UID`.
3. **Chạy migration:** SQL Editor, dán lần lượt từng file trong `supabase/migrations/` theo thứ tự số (`0001_init.sql`, `0002_catalog.sql`, ...) rồi Run.
   Sau đó đặt admin (thay UUID):
   ```sql
   insert into app_settings (key, value) values ('admin_id', to_jsonb('UUID-CUA-USER'::text));
   ```
4. **Điền env:** `cp .env.local.example .env.local`, điền khóa Supabase (Project Settings > API) và payOS.
5. **Chạy:** `npm install && npm run dev`, mở http://localhost:3000, đăng nhập bằng user ở bước 2.
   Trang "Hôm nay" báo "Kết nối Supabase ổn" nghĩa là RLS và `is_admin()` đã chạy đúng.

## Cấu trúc

- `src/proxy.ts`: chặn mọi trang trừ `/login`, `/thanks` và webhook (Next 16 đổi tên middleware thành proxy).
- `src/lib/payos.ts`, `src/lib/payments.ts`: tạo mã QR, hủy mã, kiểm tra lại. `src/app/api/webhooks/payos/route.ts`: nhận tiền.
- `src/lib/supabase/server.ts`: client theo phiên admin. `admin.ts`: service role, chỉ dùng cho webhook.
- `supabase/migrations/`: schema, RLS, hàm `consume_fifo`. `0002`: ghi phiên đi chợ, sửa/xóa lô chưa dùng, lưu phiên bản công thức, xem trước giá vốn FIFO (`recipe_breakdown`), view `ingredient_stock`. `0003`: giá combo trong `app_settings` (`combo_price`). `0004`: cấp quyền cho vai trò `authenticated` (dự án Supabase mới không tự cấp). `0005`: bán hàng (`confirm_order`, `cancel_order`, `record_manual_payment`, `loaves_possible`). `0006`: thứ tự FIFO ổn định khi hai lô cùng giờ nhập (cột `stock_batches.seq`). `0007`: thanh toán payOS (`payment_links`, `apply_bank_payment` chỉ service role gọi được, Realtime trên `payments`).
- Menu dọc bên trái; bấm một dòng bảng để mở bảng chi tiết trượt từ phải (`?id=` trên URL).
- Trước khi bán: Cài đặt → thêm gói ship; Nguyên liệu → thêm túi, muỗng (loại Bao bì) để chọn ở trang Bán; Công thức → giá lẻ, giá combo.

## Bật thanh toán payOS

1. Chạy `0007_payos.sql` trong SQL Editor.
2. Điền `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` (payOS > Kênh thanh toán > khóa tích hợp) và `NEXT_PUBLIC_APP_URL` vào `.env.local` (và biến môi trường nơi deploy). Khóa payOS không có tiền tố `NEXT_PUBLIC_`.
3. Deploy lên địa chỉ công khai (vd Vercel). payOS không gọi được `localhost`.
4. Cài đặt → "Đăng ký webhook với payOS". payOS sẽ gọi thử một lần; khoản thử hiện ở trang Thanh toán mục "chưa khớp đơn", bỏ qua được.
5. Cài đặt → "Bật thông báo trên máy này" để có thông báo hệ thống khi nhận tiền.

Chạy ở máy (chưa deploy) vẫn tạo được mã QR và khách vẫn trả được; chỉ webhook không về. Khi đó bấm "Kiểm tra lại" trong đơn để hỏi payOS.

## Deploy miễn phí (Vercel + GitHub Actions)

Workflow `.github/workflows/ci-deploy.yml`:
- Mở/cập nhật PR vào `main`: chạy lint, typecheck, build; qua thì deploy bản xem thử (preview) và dán link vào PR.
- Merge vào `main`: kiểm tra rồi deploy production.
- Chưa có secret Vercel thì chỉ kiểm tra, không deploy.

`vercel.json` tắt tự deploy của Vercel (để chỉ GitHub Actions deploy, sau khi kiểm tra qua) và đặt server ở Singapore (`sin1`). Nếu Supabase của bạn ở vùng khác, đổi `regions` cho gần Supabase.

Làm một lần:
1. Đẩy code lên GitHub (repo private được), nhánh chính tên `main`.
2. Vào vercel.com, đăng nhập bằng GitHub, "Add New → Project", chọn repo, bấm Deploy.
3. Vercel → Project → Settings → Environment Variables, thêm cho cả **Production** và **Preview**:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY`, `NEXT_PUBLIC_APP_URL` (= địa chỉ production, ví dụ `https://tiem-banh.vercel.app`).
4. Lấy 3 giá trị cho GitHub → repo → Settings → Secrets and variables → Actions:
   - `VERCEL_TOKEN`: vercel.com → Account Settings → Tokens → Create.
   - `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`: Vercel → Project → Settings → General (Project ID); Team/Account Settings → General (ID). Hoặc chạy `npx vercel link` trong máy rồi xem `.vercel/project.json`.
5. Mở app production → Cài đặt → "Đăng ký webhook với payOS".

Lưu ý:
- Bản preview dùng chung database thật nếu bạn nhập cùng khóa Supabase. Đơn tạo trên preview là đơn thật.
- Webhook payOS chỉ gửi về địa chỉ production; trên preview dùng nút "Kiểm tra lại".
- Migration SQL vẫn chạy tay trong Supabase SQL Editor trước khi merge code cần nó.
- Supabase gói miễn phí tạm dừng project nếu 7 ngày không ai dùng; vào dashboard bấm Restore là chạy lại.

## Bước tiếp theo

Báo cáo theo khoảng ngày, tách theo vị (bước 4).
