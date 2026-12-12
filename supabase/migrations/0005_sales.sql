-- Bước 3: bán hàng + kho. confirm_order / cancel_order chạy trong một transaction: lỗi là quay lui hết.

alter table orders add column ship_mode text not null default 'none' check (ship_mode in ('none', 'pack', 'manual'));
alter table orders add column shipping_pack_id uuid references shipping_packs (id);

-- Túi xách là một nguyên liệu loại bao bì, chọn trong Cài đặt.
insert into app_settings (key, value) values ('bag_ingredient_id', 'null') on conflict (key) do nothing;

-- Thêm giá trị tồn vào view tồn kho (thêm cột ở cuối).
create or replace view ingredient_stock with (security_invoker = true) as
select
  i.id,
  i.name,
  i.unit,
  i.kind,
  i.low_stock_at,
  i.active,
  coalesce((select sum(b.qty_left) from stock_batches b where b.ingredient_id = i.id), 0) as qty_on_hand,
  (select b.unit_cost from stock_batches b
    where b.ingredient_id = i.id and b.qty_left > 0
    order by b.received_at, b.id limit 1) as current_unit_cost,
  (select b.unit_cost from stock_batches b
    where b.ingredient_id = i.id
    order by b.received_at desc, b.id desc limit 1) as last_unit_cost,
  coalesce((select sum(b.qty_left * b.unit_cost) from stock_batches b where b.ingredient_id = i.id), 0) as stock_value
from ingredients i;

-- Phiên bản công thức áp dụng cho một vị vào một ngày.
create function recipe_version_at(p_product uuid, p_day date) returns uuid
language sql stable as $$
  select id from recipe_versions
  where product_id = p_product and effective_from <= p_day
  order by effective_from desc limit 1;
$$;

create function vn_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Ho_Chi_Minh')::date; $$;

-- Các dòng bánh của một đơn từ input:
-- {singles: [{product_id, qty}], gifts: [{product_id, qty}], combos: n}
-- Combo = mỗi vị 1 ổ (đúng 2 vị), nên combo n ổ thành 2 dòng, mỗi dòng qty n.
create function order_lines(p jsonb)
returns table (product_id uuid, kind text, qty int)
language sql stable as $$
  select x.product_id, x.kind, x.qty from (
    select (e->>'product_id')::uuid as product_id, 'single'::text as kind, (e->>'qty')::int as qty
    from jsonb_array_elements(coalesce(p->'singles', '[]'::jsonb)) e
    union all
    select (e->>'product_id')::uuid, 'gift', (e->>'qty')::int
    from jsonb_array_elements(coalesce(p->'gifts', '[]'::jsonb)) e
    union all
    select pr.id, 'combo', coalesce((p->>'combos')::int, 0)
    from products pr
  ) x
  where x.qty > 0;
$$;

-- Chốt đơn. Input jsonb:
--   sold_at, payment_method ('bank'|'cash'), note,
--   singles, gifts, combos (xem order_lines),
--   bags (null = tự tính), ship_mode ('none'|'pack'|'manual'), ship_fee, ship_cost (khi manual).
create function confirm_order(p jsonb) returns uuid
language plpgsql as $$
declare
  v_sold_at timestamptz := coalesce(nullif(p->>'sold_at', '')::timestamptz, now());
  v_day date := (coalesce(nullif(p->>'sold_at', '')::timestamptz, now()) at time zone 'Asia/Ho_Chi_Minh')::date;
  v_method text := p->>'payment_method';
  v_combos int := coalesce((p->>'combos')::int, 0);
  v_ship_mode text := coalesce(nullif(p->>'ship_mode', ''), 'none');
  v_ship_fee bigint := coalesce((p->>'ship_fee')::bigint, 0);
  v_ship_cost bigint := 0;
  v_pack record;
  v_pack_id uuid;
  v_bag_max int;
  v_bag_ing uuid;
  v_bags int;
  v_combo_price bigint;
  v_order uuid;
  v_code bigint;
  v_group uuid := gen_random_uuid();
  v_combo_idx int := 0;
  v_paid_loaves int;
  v_gift_loaves int;
  v_subtotal bigint := 0;
  v_cogs bigint := 0;
  v_missing text;
  v_line_cost numeric;
  v_line_total bigint;
  v_total bigint;
  r record;
  ri record;
begin
  if v_method is null or v_method not in ('bank', 'cash') then
    raise exception 'Chọn chuyển khoản hoặc tiền mặt.';
  end if;
  if v_ship_mode not in ('none', 'pack', 'manual') then
    raise exception 'Cách ship không hợp lệ.';
  end if;
  if v_ship_fee < 0 then raise exception 'Phí ship thu khách không được âm.'; end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p->'singles', '[]'::jsonb) || coalesce(p->'gifts', '[]'::jsonb)) e
    where (e->>'qty')::int < 0
  ) or v_combos < 0 then
    raise exception 'Số ổ không được âm.';
  end if;
  if v_combos > 0 and (select count(*) from products) <> 2 then
    raise exception 'Combo cần đúng 2 vị bánh.';
  end if;
  if exists (select 1 from order_lines(p) l where not exists (select 1 from products pr where pr.id = l.product_id)) then
    raise exception 'Có vị bánh không tồn tại.';
  end if;

  select coalesce(sum(qty) filter (where kind <> 'gift'), 0), coalesce(sum(qty) filter (where kind = 'gift'), 0)
  into v_paid_loaves, v_gift_loaves
  from order_lines(p);
  if v_paid_loaves + v_gift_loaves = 0 then
    raise exception 'Đơn chưa có ổ bánh nào.';
  end if;

  -- Giá bán
  if exists (select 1 from order_lines(p) l join products pr on pr.id = l.product_id
             where l.kind = 'single' and pr.retail_price <= 0) then
    raise exception 'Chưa đặt giá bán lẻ cho: %', (
      select string_agg(distinct pr.name, ', ') from order_lines(p) l join products pr on pr.id = l.product_id
      where l.kind = 'single' and pr.retail_price <= 0);
  end if;
  select coalesce((value #>> '{}')::bigint, 0) into v_combo_price from app_settings where key = 'combo_price';
  if v_combos > 0 and coalesce(v_combo_price, 0) <= 0 then
    raise exception 'Chưa đặt giá combo (trang Công thức).';
  end if;

  -- Công thức theo ngày bán
  select string_agg(distinct pr.name, ', ') into v_missing
  from order_lines(p) l join products pr on pr.id = l.product_id
  where recipe_version_at(l.product_id, v_day) is null;
  if v_missing is not null then
    raise exception 'Chưa có công thức áp dụng ngày % cho: %', to_char(v_day, 'DD/MM/YYYY'), v_missing;
  end if;

  -- Túi xách: tối đa bag_max ổ mỗi túi, bánh tặng không tính túi; cho sửa tay.
  select coalesce((value #>> '{}')::int, 2) into v_bag_max from app_settings where key = 'bag_max_loaves';
  v_bag_max := greatest(coalesce(v_bag_max, 2), 1);
  v_bags := coalesce(nullif(p->>'bags', '')::int, ceil(v_paid_loaves::numeric / v_bag_max)::int);
  if v_bags < 0 then raise exception 'Số túi không được âm.'; end if;
  select nullif(value #>> '{}', '')::uuid into v_bag_ing from app_settings where key = 'bag_ingredient_id';
  if v_bags > 0 and v_bag_ing is null then
    raise exception 'Chưa chọn túi xách trong Cài đặt.';
  end if;

  -- Kiểm tra thiếu hàng trước, liệt kê đủ mọi thứ thiếu.
  with needs as (
    select ri2.ingredient_id, ri2.qty_per_loaf * l.qty as need
    from order_lines(p) l
    join recipe_items ri2 on ri2.version_id = recipe_version_at(l.product_id, v_day)
    union all
    select v_bag_ing, v_bags::numeric where v_bags > 0
  ), agg as (
    select ingredient_id, sum(need) as need from needs group by ingredient_id
  )
  select string_agg(
    format('%s (cần %s, còn %s %s)', i.name, trim_scale(a.need), trim_scale(coalesce(s.on_hand, 0)), i.unit),
    ', ' order by i.name)
  into v_missing
  from agg a
  join ingredients i on i.id = a.ingredient_id
  left join lateral (select sum(b.qty_left) as on_hand from stock_batches b where b.ingredient_id = a.ingredient_id) s on true
  where coalesce(s.on_hand, 0) < a.need;
  if v_missing is not null then
    raise exception 'Không đủ hàng: %', v_missing;
  end if;

  insert into orders (sold_at, note, payment_method, ship_mode, ship_fee, bags_used)
  values (v_sold_at, nullif(trim(p->>'note'), ''), v_method, v_ship_mode, v_ship_fee, v_bags)
  returning id, code into v_order, v_code;

  -- Trừ kho từng dòng, chụp giá vốn và giá bán.
  for r in
    select l.product_id, l.kind, l.qty, pr.retail_price, recipe_version_at(l.product_id, v_day) as vid
    from order_lines(p) l join products pr on pr.id = l.product_id
    -- Dòng bán trừ kho trước, bánh tặng sau.
    order by case l.kind when 'single' then 0 when 'combo' then 1 else 2 end, pr.name
  loop
    v_line_cost := 0;
    for ri in select ingredient_id, qty_per_loaf from recipe_items where version_id = r.vid loop
      v_line_cost := v_line_cost + consume_fifo(ri.ingredient_id, ri.qty_per_loaf * r.qty, 'order', v_order);
    end loop;

    if r.kind = 'single' then
      v_line_total := r.retail_price * r.qty;
    elsif r.kind = 'combo' then
      -- Chia đều giá combo; lẻ 1 đồng thì vị đầu (theo tên) nhận phần làm tròn lên.
      v_line_total := r.qty * (case when v_combo_idx = 0 then v_combo_price - v_combo_price / 2 else v_combo_price / 2 end);
      v_combo_idx := v_combo_idx + 1;
    else
      v_line_total := 0;
    end if;

    insert into order_items (order_id, product_id, recipe_version_id, line_kind, combo_group, qty, line_total, cogs)
    values (v_order, r.product_id, r.vid, r.kind, case when r.kind = 'combo' then v_group end,
            r.qty, v_line_total, round(v_line_cost));

    if r.kind <> 'gift' then
      v_subtotal := v_subtotal + v_line_total;
      v_cogs := v_cogs + round(v_line_cost);
    end if;
  end loop;

  if v_bags > 0 then
    v_cogs := v_cogs + round(consume_fifo(v_bag_ing, v_bags, 'order', v_order));
  end if;

  -- Ship
  if v_ship_mode = 'pack' then
    select id, price, trips_total into v_pack from shipping_packs
    where trips_used < trips_total order by bought_at, id limit 1 for update;
    if not found then
      raise exception 'Hết chuyến trong gói ship. Thêm gói ở Cài đặt hoặc nhập chi phí ship tay.';
    end if;
    v_pack_id := v_pack.id;
    update shipping_packs set trips_used = trips_used + 1 where id = v_pack_id;
    v_ship_cost := round(v_pack.price::numeric / v_pack.trips_total);
  elsif v_ship_mode = 'manual' then
    v_ship_cost := coalesce((p->>'ship_cost')::bigint, 0);
    if v_ship_cost < 0 then raise exception 'Chi phí ship không được âm.'; end if;
  end if;

  v_total := v_subtotal + v_ship_fee;
  update orders set
    subtotal = v_subtotal,
    ship_cost = v_ship_cost,
    shipping_pack_id = v_pack_id,
    cogs = v_cogs,
    profit = v_subtotal + v_ship_fee - v_cogs - v_ship_cost,
    pay_order_code = case when v_method = 'bank' then v_code end,
    paid_amount = case when v_method = 'cash' then v_total else 0 end,
    pay_status = case when v_method = 'cash' or v_total = 0 then 'paid' else 'unpaid' end
  where id = v_order;

  if v_method = 'cash' and v_total > 0 then
    insert into payments (order_id, method, amount, paid_at) values (v_order, 'cash', v_total, v_sold_at);
  end if;

  return v_order;
end $$;

-- Hủy đơn: hoàn đúng các lô đã trừ, trả lại chuyến ship. Đơn đã thu tiền thì đánh dấu cần hoàn tiền tay.
create function cancel_order(p_order uuid) returns void
language plpgsql as $$
declare
  o record;
  m record;
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'Không tìm thấy đơn.'; end if;
  if o.status = 'cancelled' then raise exception 'Đơn đã hủy rồi.'; end if;

  for m in
    select batch_id, ingredient_id, -qty as qty, unit_cost from stock_moves
    where ref_type = 'order' and ref_id = p_order and qty < 0
  loop
    update stock_batches set qty_left = qty_left + m.qty where id = m.batch_id;
    insert into stock_moves (batch_id, ingredient_id, qty, unit_cost, ref_type, ref_id)
    values (m.batch_id, m.ingredient_id, m.qty, m.unit_cost, 'cancel', p_order);
  end loop;

  if o.shipping_pack_id is not null then
    update shipping_packs set trips_used = trips_used - 1 where id = o.shipping_pack_id and trips_used > 0;
  end if;

  update orders set
    status = 'cancelled',
    pay_status = case when paid_amount > 0 then 'refund_needed' else pay_status end
  where id = p_order;
end $$;

-- Ghi tay đã nhận chuyển khoản (khách chuyển ngoài link payOS, hoặc trước khi có payOS).
create function record_manual_payment(p_order uuid) returns void
language plpgsql as $$
declare
  o record;
  v_due bigint;
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'Không tìm thấy đơn.'; end if;
  if o.status = 'cancelled' then raise exception 'Đơn đã hủy.'; end if;
  v_due := o.subtotal + o.ship_fee - o.paid_amount;
  if v_due <= 0 then raise exception 'Đơn đã thu đủ tiền.'; end if;
  insert into payments (order_id, method, amount) values (p_order, o.payment_method, v_due);
  update orders set paid_amount = paid_amount + v_due, pay_status = 'paid' where id = p_order;
end $$;

-- Còn làm được bao nhiêu ổ mỗi vị theo công thức hôm nay (chưa tính túi xách).
create function loaves_possible()
returns table (product_id uuid, name text, loaves numeric, limiting text)
language sql stable as $$
  with v as (
    select pr.id, pr.name, recipe_version_at(pr.id, vn_today()) as vid from products pr
  ), per as (
    select v.id, i.name as ing, floor(coalesce(s.on_hand, 0) / ri.qty_per_loaf) as n
    from v
    join recipe_items ri on ri.version_id = v.vid
    join ingredients i on i.id = ri.ingredient_id
    left join lateral (select sum(b.qty_left) as on_hand from stock_batches b where b.ingredient_id = ri.ingredient_id) s on true
  )
  select v.id, v.name, min(per.n), (array_agg(per.ing order by per.n, per.ing))[1]
  from v left join per on per.id = v.id
  group by v.id, v.name
  order by v.name;
$$;

grant execute on all functions in schema public to authenticated;
grant select on ingredient_stock to authenticated;
