-- Thiết bị và khấu hao (đường thẳng): khấu hao tháng = giá mua / số tháng dùng.
-- Khấu hao chia vào từng ổ: khấu hao mỗi ổ = tổng khấu hao tháng của thiết bị đang trong hạn
-- / số ổ dự kiến mỗi tháng (app_settings.loaves_per_month). confirm_order cộng vào giá vốn ổ
-- (cả bánh tặng) và chụp vào order_items.depreciation.

create table equipment (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  bought_at date not null default vn_today(),
  price bigint not null check (price > 0),
  life_months int not null check (life_months > 0),
  disposed_at date,
  note text,
  created_at timestamptz not null default now(),
  check (disposed_at is null or disposed_at >= bought_at)
);

alter table equipment enable row level security;
create policy admin_all on equipment for all to authenticated using (is_admin()) with check (is_admin());

-- Số tháng đã khấu hao tính đến p_day: tháng bắt đầu dùng tính là một tháng, tối đa p_life.
-- Thanh lý ngày X thì ngày cuối còn khấu hao là X - 1.
create function equipment_months_used(p_bought date, p_life int, p_disposed date, p_day date)
returns int language sql immutable as $$
  select case
    when d < p_bought then 0
    else least(p_life, (extract(year from age(d, p_bought)) * 12 + extract(month from age(d, p_bought)))::int + 1)
  end
  from (select case when p_disposed is not null and p_disposed <= p_day then p_disposed - 1 else p_day end as d) x;
$$;

-- Thiết bị còn khấu hao vào ngày p_day: đã mua, chưa hết hạn, chưa thanh lý.
create function equipment_active_on(p_bought date, p_life int, p_disposed date, p_day date)
returns boolean language sql immutable as $$
  select p_day >= p_bought
     and p_day < (p_bought + make_interval(months => p_life))::date
     and (p_disposed is null or p_day < p_disposed);
$$;

create view equipment_status with (security_invoker = true) as
select
  e.*,
  e.price::numeric / e.life_months as monthly,
  m.used as months_used,
  least(e.price, round(e.price::numeric * m.used / e.life_months))::bigint as accumulated,
  (e.price - least(e.price, round(e.price::numeric * m.used / e.life_months)))::bigint as remaining,
  equipment_active_on(e.bought_at, e.life_months, e.disposed_at, vn_today()) as in_use
from equipment e
cross join lateral (select equipment_months_used(e.bought_at, e.life_months, e.disposed_at, vn_today()) as used) m;

-- Tổng khấu hao một tháng của các thiết bị đang khấu hao vào ngày p_day.
create function equipment_monthly_total(p_day date) returns numeric
language sql stable as $$
  select coalesce(sum(price::numeric / life_months), 0) from equipment
  where equipment_active_on(bought_at, life_months, disposed_at, p_day);
$$;

-- Khấu hao mỗi ổ (đồng, chưa làm tròn). Có thiết bị mà chưa đặt số ổ dự kiến thì trả null.
create function depreciation_per_loaf(p_day date) returns numeric
language plpgsql stable as $$
declare
  v_total numeric := equipment_monthly_total(p_day);
  v_loaves numeric;
begin
  if v_total = 0 then return 0; end if;
  select nullif(value #>> '{}', '')::numeric into v_loaves from app_settings where key = 'loaves_per_month';
  if coalesce(v_loaves, 0) <= 0 then return null; end if;
  return v_total / v_loaves;
end $$;

alter table order_items add column depreciation bigint not null default 0;

-- confirm_order: như 0005, thêm khấu hao mỗi ổ vào giá vốn từng dòng.
create or replace function confirm_order(p jsonb) returns uuid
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
  v_dep_loaf bigint;
  v_line_dep bigint;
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

  -- Khấu hao thiết bị mỗi ổ theo ngày bán.
  v_dep_loaf := round(depreciation_per_loaf(v_day));
  if v_dep_loaf is null then
    raise exception 'Chưa đặt số ổ dự kiến mỗi tháng để chia khấu hao (trang Thiết bị).';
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

  -- Trừ kho từng dòng, chụp giá vốn (nguyên liệu + khấu hao) và giá bán.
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
    v_line_dep := v_dep_loaf * r.qty;

    if r.kind = 'single' then
      v_line_total := r.retail_price * r.qty;
    elsif r.kind = 'combo' then
      -- Chia đều giá combo; lẻ 1 đồng thì vị đầu (theo tên) nhận phần làm tròn lên.
      v_line_total := r.qty * (case when v_combo_idx = 0 then v_combo_price - v_combo_price / 2 else v_combo_price / 2 end);
      v_combo_idx := v_combo_idx + 1;
    else
      v_line_total := 0;
    end if;

    insert into order_items (order_id, product_id, recipe_version_id, line_kind, combo_group, qty, line_total, cogs, depreciation)
    values (v_order, r.product_id, r.vid, r.kind, case when r.kind = 'combo' then v_group end,
            r.qty, v_line_total, round(v_line_cost) + v_line_dep, v_line_dep);

    if r.kind <> 'gift' then
      v_subtotal := v_subtotal + v_line_total;
      v_cogs := v_cogs + round(v_line_cost) + v_line_dep;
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
