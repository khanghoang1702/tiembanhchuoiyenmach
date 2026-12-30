@AGENTS.md

# Tiệm bánh: bối cảnh dự án

Web app quản lý tiệm bánh chuối (2 vị: Cacao, Truyền thống). Thay thế file Excel. Next.js 16 (App Router, dùng `proxy.ts`, không phải middleware) + Supabase. Một repo, một admin, không có bảng user.
Đặc tả đầy đủ: https://claude.ai/artifact/1F7tPRfqbYGm84cMLSntus ("Đặc tả app quản lý tiệm bánh"). Khi có mâu thuẫn, đặc tả đó thắng file này.

## Quy tắc nghiệp vụ (đã chốt)

- Giá vốn FIFO theo lô nhập (`stock_batches`); giá mới không ghi đè lô cũ. Trừ kho lúc chốt đơn bằng `consume_fifo`, mọi biến động có dòng `stock_moves`. Hủy đơn hoàn đúng lô đã trừ.
- Công thức có ngày hiệu lực (`recipe_versions.effective_from`); đơn dùng bản mới nhất có ngày <= ngày bán. Đổi nguyên liệu = thêm phiên bản mới.
- Đơn lưu bản chụp giá vốn, công thức, giá bán, lãi lúc chốt; sửa danh mục sau không đổi đơn cũ.
- Bán lẻ: 1 hộp mỗi ổ. Combo: đúng 2 ổ KHÁC vị, giá combo chia đều 2 ổ, 2 hộp. Hai ổ cùng vị là bán lẻ.
- Đồ kèm (túi xách, muỗng...; chủ tiệm chốt 29/12/2026, thay cách tự tính túi trong đặc tả): mỗi đơn tự chọn số lượng ở trang Bán hoặc tick "Không kèm gì", không cài đặt trước, không tự tính. Danh sách = bao bì đang dùng không nằm trong công thức hiện hành. Trừ kho, cộng giá vốn đơn, chụp vào `orders.extras` (`0011_order_extras.sql`); `bags_used` chỉ còn cho đơn cũ.
- Bánh tặng: trừ nguyên liệu + hộp, doanh thu 0, giá vốn vào chi phí quà tặng của kỳ.
- Ship: chi phí thật = giá gói / số chuyến (Ahamove 45.000đ / 20 = 2.250đ), trừ vào lãi đơn. Phí ship thu khách ghi riêng.
- Lãi đơn = tiền bánh + ship thu khách - giá vốn FIFO - chi phí ship. Lãi kỳ = tổng lãi đơn - giá vốn bánh tặng - hao hụt - chi phí cố định (`fixed_costs`, tự nhập).
- Thiết bị (`equipment`, `0009_equipment.sql`, trang `/equipment`): khấu hao đường thẳng = giá mua / số tháng, tháng mua tính là tháng 1, dừng ở ngày thanh lý. Khấu hao mỗi ổ = tổng khấu hao tháng của thiết bị đang khấu hao / `app_settings.loaves_per_month` (`depreciation_per_loaf`), làm tròn đồng; `confirm_order` cộng vào giá vốn mọi ổ (cả bánh tặng), chụp vào `order_items.depreciation` (đã gồm trong `cogs`). Có thiết bị mà chưa đặt số ổ dự kiến thì chặn đơn.
- Thiếu nguyên liệu/hộp/túi: KHÔNG tạo được đơn, báo lỗi nêu rõ thiếu gì (hàm SQL ném lỗi, cả transaction quay lui).
- Logic tiền và kho nằm trong hàm Postgres (`confirm_order`, `cancel_order`, `consume_fifo`); Next.js gọi qua `supabase.rpc` từ Server Actions. Không để trình duyệt ghi thẳng vào bảng tiền/kho.

## Thanh toán

- Lúc tạo đơn chọn `bank` hoặc `cash`. Tiền mặt: ghi `payments` (cash) ngay lúc chốt.
- Chuyển khoản: payOS (kênh đã liên kết OCB). Sau khi chốt, tạo link payOS với `orderCode` = `orders.pay_order_code` (số nguyên duy nhất), lưu `checkout_url` + QR, hiện QR cho khách quét. Hủy đơn chưa trả = `cancelPaymentLink`.
- Webhook `POST /api/webhooks/payos`: kiểm chữ ký bằng checksum key (SDK `@payos/node`), tìm đơn theo orderCode, so số tiền, chặn trùng bằng unique (provider, external_id) trên `payment_events`, ghi `payments`. Dùng service role (`src/lib/supabase/admin.ts`). Có nút "Kiểm tra lại" hỏi payOS khi lỡ webhook.
- Tên trường webhook phải đối chiếu tài liệu payOS lúc tích hợp.
- Mỗi lần tạo mã là một dòng `payment_links` với `order_code` riêng (sequence `payos_order_code_seq`), webhook tìm đơn qua bảng này, nên mã cũ khách lỡ trả vẫn khớp. App tự đặt `expiredAt` theo `app_settings.payos_link_minutes` (mặc định 24 giờ; tài liệu payOS không ghi mặc định).
- Nội dung chuyển khoản (`transfer_text`, `0012_customer_name.sql`): `<tên khách>_<DD/MM> <mã đơn 6 số>`, bỏ dấu, tối đa 25 ký tự; không tên thì `DH`. payOS từ chối thì `createPaymentLink` thử lại với `DH<mã đơn>`. Khớp đơn luôn bằng `order_code`, không bằng nội dung.
- Cộng tiền chỉ qua `apply_bank_payment` (chỉ `service_role` được gọi): webhook có chữ ký hợp lệ, hoặc "Kiểm tra lại" (Server Action kiểm admin rồi dùng service role). Trình duyệt chỉ nghe Realtime bảng `payments` (`payment-listener.tsx`), phải `realtime.setAuth` bằng token đăng nhập trước khi join kênh.

## Bảo mật

Tắt đăng ký Supabase. RLS bật mọi bảng, policy `is_admin()` (so `auth.uid()` với `app_settings.admin_id`). Tài khoản chỉ xem (`0013_viewer.sql`): uuid trong `app_settings.viewer_ids`, policy `viewer_read` + trigger `admin_write_only` trên mọi bảng; thêm bảng mới phải thêm cả hai. Server Action dùng service role phải kiểm `is_admin`, không dựa vào việc đọc được dòng. Service role key và khóa payOS chỉ ở server, không bao giờ `NEXT_PUBLIC_`. `.env.local` không commit.

## Quy ước

Tiền = bigint đồng. Số lượng numeric(12,3). Giờ lưu timestamptz, nhóm theo ngày ở Asia/Ho_Chi_Minh. Giao diện tiếng Việt, nền sáng, chữ to.

Giao diện (chủ tiệm chốt 12/12/2026, thay cho thanh điều hướng dưới đáy trong đặc tả): menu dọc bên trái (`src/app/(app)/sidebar.tsx`; điện thoại là nút ☰ mở ngăn kéo), nội dung bên phải dạng bảng. Chi tiết/thêm/sửa mở bằng bảng trượt từ phải (`src/components/drawer.tsx`) qua tham số URL `?id=` hoặc `?new=`, không dùng route `[id]` riêng; dòng bảng bấm được dùng `RowLink`. `cacheComponents` bật: mọi chỗ đọc cookie/DB/searchParams nằm trong `<Suspense>`.

## Tiến độ (lộ trình)

1. Nền: Next.js, Supabase, đăng nhập 1 admin, RLS, migration `0001_init.sql`: XONG.
2. Danh mục + đi chợ: nguyên liệu, lô, công thức theo ngày, giá combo (`app_settings.combo_price`): CODE XONG (`0002`, `0003`), chờ đối chiếu giá vốn mỗi ổ với Excel.
3. Bán + kho: `confirm_order`, `cancel_order`, `record_manual_payment`, tồn kho, Đơn, Cài đặt (gói ship): CODE XONG (`0005_sales.sql`, `0006_fifo_order.sql`), đã qua test Playwright trên Supabase local; chờ thử đơn combo + đơn tặng so Excel.

Phiên đi chợ sửa được cả phiên (`0008_edit_purchase.sql`: `update_purchase`, `delete_purchase`); lô đã dùng giữ nguyên, có lô đã dùng thì khóa ngày. Form nhập dài chặn Enter tự lưu.

FIFO luôn xếp `received_at, seq` (không dùng `id`, là uuid ngẫu nhiên). Form gọi Server Action dùng `ActionForm` hoặc `submitNoReset` (`src/components/action-form.tsx`), không dùng `<form action={...}>` vì React 19 tự reset form.
4. Báo cáo: lọc theo ngày, tách vị.
5. Thanh toán payOS: link + QR theo đơn, webhook, kiểm tra lại: CODE XONG (`0007_payos.sql`), đã qua test Playwright với server payOS giả; chờ thử với khóa thật sau khi deploy.
6. Hoàn thiện: hao hụt, gói ship, công nợ, chi phí cố định, PWA, xuất CSV.
