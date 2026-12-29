-- Webhook payOS và "Kiểm tra lại" gọi apply_bank_payment bằng service_role. Hàm chạy bằng quyền người gọi,
-- mà 0004 chỉ cấp quyền bảng cho authenticated. Dự án Supabase không tự cấp quyền bảng thì service_role
-- bị "permission denied": khách đã trả nhưng đơn vẫn "Chờ chuyển khoản".
-- Chỉ cấp đúng các bảng hàm này đụng tới. Chạy lại nhiều lần không sao.

grant usage on schema public to service_role;
grant select, insert, update on payment_events to service_role;
grant select, update on payment_links to service_role;
grant select, update on orders to service_role;
grant select, insert on payments to service_role;
grant execute on function apply_bank_payment(bigint, bigint, text, timestamptz, jsonb) to service_role;
