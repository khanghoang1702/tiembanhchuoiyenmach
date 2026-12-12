-- Cấp quyền cho người đã đăng nhập (vai trò authenticated) gọi bảng, view, hàm qua API.
-- Dự án Supabase mới có thể không tự cấp quyền cho bảng tạo bằng SQL. RLS (is_admin()) vẫn chặn mọi người trừ admin.
-- Không cấp gì cho anon (khách chưa đăng nhập). Chạy lại nhiều lần không sao.

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Bảng, hàm tạo sau này cũng tự có quyền.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;
