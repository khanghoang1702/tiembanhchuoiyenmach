-- Bước 5: thanh toán chuyển khoản qua payOS.
-- Mỗi lần tạo mã QR là một dòng payment_links với orderCode riêng (payOS bắt orderCode duy nhất).
-- Mã cũ hết hạn/thay thế vẫn giữ lại để khách lỡ trả theo mã cũ vẫn khớp được đơn.

-- orderCode gửi payOS: bắt đầu từ giây Unix lúc chạy migration để không trùng mã đã dùng trước đó
-- trên cùng tài khoản payOS (vd lúc thử nghiệm).
-- File này chạy lại được nhiều lần (if not exists / or replace) nếu lần trước lỗi giữa chừng.
create sequence if not exists payos_order_code_seq;
select setval('payos_order_code_seq',
  greatest(extract(epoch from now())::bigint, (select last_value from payos_order_code_seq)));

create table if not exists payment_links (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders (id) on delete cascade,
  order_code bigint not null unique default nextval('payos_order_code_seq'),
  amount bigint not null check (amount > 0),
  description text not null,
  status text not null default 'CREATING'
    check (status in ('CREATING', 'PENDING', 'PAID', 'UNDERPAID', 'CANCELLED', 'EXPIRED', 'REPLACED', 'FAILED')),
  payment_link_id text,
  checkout_url text,
  qr_code text,
  bin text,
  account_number text,
  account_name text,
  expires_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists payment_links_order_idx on payment_links (order_id, created_at desc);

alter table payment_links enable row level security;
drop policy if exists admin_all on payment_links;
create policy admin_all on payment_links for all to authenticated using (is_admin()) with check (is_admin());
grant select, insert, update, delete on payment_links to authenticated;
grant usage, select on sequence payos_order_code_seq to authenticated;

-- Liên kết khoản tiền với mã QR nhận được nó (null: nhận tay hoặc tiền mặt).
alter table payments add column if not exists payment_link_id uuid references payment_links (id);
-- Sự kiện webhook không khớp đơn nào thì vẫn lưu để xem ở trang Thanh toán.
alter table payment_events add column if not exists order_id uuid references orders (id);
alter table payment_events add column if not exists result text;

-- Thời hạn mã QR (phút). payOS không ghi rõ mặc định nên app tự đặt expiredAt.
insert into app_settings (key, value) values ('payos_link_minutes', '1440') on conflict (key) do nothing;

-- Bắt đầu tạo mã QR cho phần còn nợ của đơn: kiểm tra đơn, thay mã đang chờ, giữ chỗ orderCode.
-- Trả về dòng payment_links ở trạng thái CREATING; Server Action gọi payOS rồi save_payment_link.
create or replace function start_payment_link(p_order uuid)
returns table (link_id uuid, order_code bigint, amount bigint, description text, expires_at timestamptz, replaced bigint[])
language plpgsql as $$
declare
  o orders%rowtype;
  v_due bigint;
  v_minutes int;
  v_replaced bigint[];
  v_link payment_links%rowtype;
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'Không tìm thấy đơn.'; end if;
  if o.status <> 'confirmed' then raise exception 'Đơn đã hủy.'; end if;
  if o.payment_method <> 'bank' then raise exception 'Đơn trả tiền mặt, không cần mã QR.'; end if;
  v_due := o.subtotal + o.ship_fee - o.paid_amount;
  if v_due <= 0 then raise exception 'Đơn đã thu đủ tiền.'; end if;

  select coalesce((value #>> '{}')::int, 1440) into v_minutes from app_settings where key = 'payos_link_minutes';
  v_minutes := greatest(coalesce(v_minutes, 1440), 5);

  with r as (
    update payment_links set status = 'REPLACED'
    where payment_links.order_id = p_order and status in ('CREATING', 'PENDING', 'UNDERPAID')
    returning payment_links.order_code
  )
  select array_agg(r.order_code) into v_replaced from r;

  insert into payment_links (order_id, amount, description, expires_at)
  values (p_order, v_due, 'DH' || o.code, now() + make_interval(mins => v_minutes))
  returning * into v_link;

  return query select v_link.id, v_link.order_code, v_link.amount, v_link.description, v_link.expires_at,
    coalesce(v_replaced, '{}'::bigint[]);
end $$;

-- Lưu kết quả payOS trả về (hoặc lỗi) cho dòng vừa giữ chỗ.
create or replace function save_payment_link(p_link uuid, p jsonb) returns void
language plpgsql as $$
begin
  if p ? 'error' then
    update payment_links set status = 'FAILED', error = p->>'error' where id = p_link;
    return;
  end if;
  update payment_links set
    status = 'PENDING',
    payment_link_id = p->>'paymentLinkId',
    checkout_url = p->>'checkoutUrl',
    qr_code = p->>'qrCode',
    bin = p->>'bin',
    account_number = p->>'accountNumber',
    account_name = p->>'accountName',
    expires_at = coalesce(to_timestamp((p->>'expiredAt')::bigint), expires_at)
  where id = p_link;
  update orders set checkout_url = p->>'checkoutUrl'
  where id = (select order_id from payment_links where id = p_link);
end $$;

-- Ghi nhận một khoản chuyển khoản đã được xác thực (webhook có chữ ký hợp lệ, hoặc payOS trả khi "Kiểm tra lại").
-- Chặn trùng bằng unique (provider, external_id). Cộng tiền vào đơn; đủ thì đánh dấu đã thu.
-- Đơn đã hủy mà vẫn nhận tiền: ghi tiền và đánh dấu cần hoàn.
-- Trả về: duplicate | unmatched | paid | partial | refund_needed.
create or replace function apply_bank_payment(
  p_order_code bigint, p_amount bigint, p_reference text, p_paid_at timestamptz, p_raw jsonb
) returns text
language plpgsql as $$
declare
  v_event uuid;
  v_link payment_links%rowtype;
  o orders%rowtype;
  v_result text;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'Số tiền không hợp lệ.'; end if;

  insert into payment_events (provider, external_id, order_code, amount, paid_at, status, raw)
  values ('payos', p_reference, p_order_code, p_amount, coalesce(p_paid_at, now()), 'received', p_raw)
  on conflict (provider, external_id) do nothing
  returning id into v_event;
  if v_event is null then return 'duplicate'; end if;

  select * into v_link from payment_links where order_code = p_order_code for update;
  if found then
    select * into o from orders where id = v_link.order_id for update;
  else
    select * into o from orders where pay_order_code = p_order_code for update;
  end if;
  if o.id is null then
    update payment_events set result = 'unmatched' where id = v_event;
    return 'unmatched';
  end if;

  insert into payments (order_id, payment_event_id, payment_link_id, method, amount, paid_at)
  values (o.id, v_event, v_link.id, 'bank', p_amount, coalesce(p_paid_at, now()));

  update orders set paid_amount = paid_amount + p_amount where id = o.id returning * into o;

  if o.status = 'cancelled' then
    update orders set pay_status = 'refund_needed' where id = o.id;
    v_result := 'refund_needed';
  elsif o.paid_amount >= o.subtotal + o.ship_fee then
    update orders set pay_status = 'paid' where id = o.id;
    v_result := 'paid';
  else
    v_result := 'partial';
  end if;

  if v_link.id is not null then
    update payment_links set status = case when v_result = 'partial' then 'UNDERPAID' else 'PAID' end
    where id = v_link.id;
  end if;
  update payment_events set order_id = o.id, result = v_result where id = v_event;
  return v_result;
end $$;

-- Chỉ server (service role) gọi apply_bank_payment. Trình duyệt/admin không tự "bơm" tiền được.
revoke execute on function apply_bank_payment(bigint, bigint, text, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function apply_bank_payment(bigint, bigint, text, timestamptz, jsonb) to service_role;
grant execute on function start_payment_link(uuid), save_payment_link(uuid, jsonb) to authenticated;

-- Hủy đơn chưa trả thì các mã QR đang chờ cũng hủy (Server Action gọi payOS cancelPaymentLink).
create or replace function cancel_pending_links(p_order uuid) returns bigint[]
language sql as $$
  with r as (
    update payment_links set status = 'CANCELLED'
    where order_id = p_order and status in ('CREATING', 'PENDING', 'UNDERPAID')
    returning order_code
  )
  select coalesce(array_agg(order_code), '{}') from r;
$$;
grant execute on function cancel_pending_links(uuid) to authenticated;

-- Realtime: app nghe bảng payments để báo "đã nhận tiền" (RLS vẫn áp dụng cho người nghe).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'payments') then
    alter publication supabase_realtime add table payments;
  end if;
end $$;
