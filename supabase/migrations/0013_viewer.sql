-- Tài khoản chỉ xem: đọc được mọi bảng, không ghi được gì.
-- Danh sách nằm ở app_settings.viewer_ids (mảng uuid của auth.users). Chạy lại nhiều lần không sao.

create or replace function is_viewer() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from app_settings
    where key = 'viewer_ids' and jsonb_typeof(value) = 'array' and value ? auth.uid()::text
  );
$$;
grant execute on function is_viewer() to authenticated;

-- RLS chỉ cho đọc thì update/delete của người xem im lặng sửa 0 dòng và app tưởng đã lưu.
-- Trigger này báo lỗi rõ. auth.uid() null = service role (webhook) hoặc SQL Editor: cho qua.
create or replace function block_non_admin_write() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and not is_admin() then
    raise exception 'Tài khoản này chỉ được xem, không sửa được.';
  end if;
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'app_settings', 'ingredients', 'purchases', 'stock_batches', 'products', 'recipe_versions',
    'recipe_items', 'shipping_packs', 'orders', 'order_items', 'stock_moves', 'waste_logs',
    'payment_events', 'payments', 'fixed_costs', 'payment_links', 'equipment'
  ] loop
    execute format('drop policy if exists viewer_read on %I', t);
    execute format('create policy viewer_read on %I for select to authenticated using (is_viewer())', t);
    execute format('drop trigger if exists admin_write_only on %I', t);
    execute format('create trigger admin_write_only before insert or update or delete on %I
      for each statement execute function block_non_admin_write()', t);
  end loop;
end $$;
