-- Bước 2: danh mục + đi chợ. Hàm chạy với quyền người gọi (RLS vẫn áp dụng: chỉ admin).

-- Hệ số đổi đơn vị sang gram (để tính kcal/fat từ số liệu trên 100 g). Đơn vị đếm (quả, cái) trả null.
create function gram_factor(p_unit text) returns numeric
language sql immutable as $$
  select case lower(trim(p_unit))
    when 'g' then 1 when 'ml' then 1
    when 'kg' then 1000 when 'l' then 1000
    else null end;
$$;

-- Một lô "chưa dùng" = chưa bị trừ lần nào.
create function batch_is_unused(p_batch uuid) returns boolean
language sql stable as $$
  select exists (select 1 from stock_batches where id = p_batch and qty_left = qty_in)
     and not exists (select 1 from stock_moves where batch_id = p_batch);
$$;

-- Xem trước giá vốn FIFO của p_qty (không ghi gì). Thiếu tồn thì phần thiếu tính theo lô nhập gần nhất.
-- Chưa từng nhập lô nào thì trả null.
create function fifo_cost_preview(p_ingredient uuid, p_qty numeric) returns numeric
language plpgsql stable as $$
declare
  b record;
  v_need numeric := p_qty;
  v_cost numeric := 0;
  v_take numeric;
  v_last numeric;
begin
  for b in
    select qty_left, unit_cost from stock_batches
    where ingredient_id = p_ingredient and qty_left > 0
    order by received_at, id
  loop
    exit when v_need <= 0;
    v_take := least(b.qty_left, v_need);
    v_cost := v_cost + v_take * b.unit_cost;
    v_need := v_need - v_take;
  end loop;
  if v_need > 0 then
    select unit_cost into v_last from stock_batches
    where ingredient_id = p_ingredient order by received_at desc, id desc limit 1;
    if v_last is null then return null; end if;
    v_cost := v_cost + v_need * v_last;
  end if;
  return v_cost;
end $$;

-- Tồn kho mỗi nguyên liệu + đơn giá lô đang dùng (lô FIFO đầu tiên còn hàng).
create view ingredient_stock with (security_invoker = true) as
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
    order by b.received_at desc, b.id desc limit 1) as last_unit_cost
from ingredients i;

-- Ghi một phiên đi chợ: mỗi dòng {ingredient_id, qty, total_price} thành một lô.
create function create_purchase(p_bought_at timestamptz, p_store text, p_note text, p_lines jsonb)
returns uuid language plpgsql as $$
declare
  v_purchase uuid;
  l jsonb;
begin
  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'Phiên đi chợ cần ít nhất một dòng.';
  end if;

  insert into purchases (bought_at, store, note)
  values (coalesce(p_bought_at, now()), nullif(trim(p_store), ''), nullif(trim(p_note), ''))
  returning id into v_purchase;

  for l in select * from jsonb_array_elements(p_lines) loop
    if (l->>'qty')::numeric <= 0 then
      raise exception 'Số lượng phải lớn hơn 0.';
    end if;
    insert into stock_batches (purchase_id, ingredient_id, qty_in, total_price, qty_left, received_at)
    values (
      v_purchase,
      (l->>'ingredient_id')::uuid,
      (l->>'qty')::numeric,
      (l->>'total_price')::bigint,
      (l->>'qty')::numeric,
      coalesce(p_bought_at, now())
    );
  end loop;

  return v_purchase;
end $$;

-- Sửa lô chưa dùng (số lượng, tổng tiền).
create function update_batch(p_batch uuid, p_qty numeric, p_total_price bigint)
returns void language plpgsql as $$
begin
  perform 1 from stock_batches where id = p_batch for update;
  if not found then raise exception 'Không tìm thấy lô.'; end if;
  if not batch_is_unused(p_batch) then
    raise exception 'Lô đã được dùng, không sửa được. Hãy nhập lô mới.';
  end if;
  if p_qty <= 0 then raise exception 'Số lượng phải lớn hơn 0.'; end if;
  if p_total_price < 0 then raise exception 'Tổng tiền không được âm.'; end if;
  update stock_batches set qty_in = p_qty, qty_left = p_qty, total_price = p_total_price where id = p_batch;
end $$;

-- Xóa lô chưa dùng; phiên đi chợ hết lô thì xóa luôn phiên. Trả về purchase_id còn lại (null nếu đã xóa phiên).
create function delete_batch(p_batch uuid)
returns uuid language plpgsql as $$
declare v_purchase uuid;
begin
  select purchase_id into v_purchase from stock_batches where id = p_batch for update;
  if not found then raise exception 'Không tìm thấy lô.'; end if;
  if not batch_is_unused(p_batch) then
    raise exception 'Lô đã được dùng, không xóa được.';
  end if;
  delete from stock_batches where id = p_batch;
  if not exists (select 1 from stock_batches where purchase_id = v_purchase) then
    delete from purchases where id = v_purchase;
    return null;
  end if;
  return v_purchase;
end $$;

-- Lưu phiên bản công thức {ingredient_id, qty_per_loaf}[]. Trùng ngày: thay định mức nếu chưa có đơn dùng.
create function save_recipe_version(p_product uuid, p_effective_from date, p_note text, p_items jsonb)
returns uuid language plpgsql as $$
declare
  v_version uuid;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Công thức cần ít nhất một nguyên liệu.';
  end if;
  if (select count(*) from jsonb_array_elements(p_items))
     <> (select count(distinct e->>'ingredient_id') from jsonb_array_elements(p_items) e) then
    raise exception 'Một nguyên liệu bị nhập hai lần trong công thức.';
  end if;

  select id into v_version from recipe_versions
  where product_id = p_product and effective_from = p_effective_from
  for update;

  if found then
    if exists (select 1 from order_items where recipe_version_id = v_version) then
      raise exception 'Phiên bản ngày % đã có đơn dùng. Hãy tạo phiên bản từ ngày khác.',
        to_char(p_effective_from, 'DD/MM/YYYY');
    end if;
    update recipe_versions set note = nullif(trim(p_note), '') where id = v_version;
    delete from recipe_items where version_id = v_version;
  else
    insert into recipe_versions (product_id, effective_from, note)
    values (p_product, p_effective_from, nullif(trim(p_note), ''))
    returning id into v_version;
  end if;

  insert into recipe_items (version_id, ingredient_id, qty_per_loaf)
  select v_version, (e->>'ingredient_id')::uuid, (e->>'qty_per_loaf')::numeric
  from jsonb_array_elements(p_items) e;

  return v_version;
end $$;

create function delete_recipe_version(p_version uuid)
returns void language plpgsql as $$
begin
  if exists (select 1 from order_items where recipe_version_id = p_version) then
    raise exception 'Phiên bản đã có đơn dùng, không xóa được.';
  end if;
  delete from recipe_versions where id = p_version;
end $$;

-- Chi tiết một phiên bản: định mức, giá vốn FIFO hiện tại, kcal, fat cho 1 ổ.
create function recipe_breakdown(p_version uuid)
returns table (
  ingredient_id uuid, name text, unit text, kind text,
  qty_per_loaf numeric, cost numeric, kcal numeric, fat numeric
)
language sql stable as $$
  select
    i.id, i.name, i.unit, i.kind, ri.qty_per_loaf,
    fifo_cost_preview(i.id, ri.qty_per_loaf),
    ri.qty_per_loaf * gram_factor(i.unit) * i.kcal_per_100g / 100,
    ri.qty_per_loaf * gram_factor(i.unit) * i.fat_per_100g / 100
  from recipe_items ri
  join ingredients i on i.id = ri.ingredient_id
  where ri.version_id = p_version
  order by i.kind, i.name;
$$;
