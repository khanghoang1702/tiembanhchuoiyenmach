-- Sửa cả phiên đi chợ sau khi đã lưu: ngày, nơi mua, ghi chú, thêm/sửa/xóa dòng.
-- Lô đã dùng cho đơn (hoặc đã có biến động kho) giữ nguyên, không sửa, không xóa.
-- Chạy lại được nhiều lần (create or replace).

-- p_lines: các dòng CHƯA dùng sau khi sửa, mỗi dòng {id?, ingredient_id, qty, total_price}.
--   có id  = lô chưa dùng của phiên này, cập nhật;
--   không id = dòng mới;
--   lô chưa dùng không có trong p_lines = xóa.
-- Lô đã dùng không gửi lên; hàm tự giữ nguyên.
create or replace function update_purchase(
  p_purchase uuid, p_bought_at timestamptz, p_store text, p_note text, p_lines jsonb
) returns void
language plpgsql as $$
declare
  v_old timestamptz;
  v_used int;
  v_kept uuid[];
  l jsonb;
begin
  select bought_at into v_old from purchases where id = p_purchase for update;
  if not found then raise exception 'Không tìm thấy phiên đi chợ.'; end if;
  perform 1 from stock_batches where purchase_id = p_purchase for update;

  select count(*) into v_used from stock_batches b
  where b.purchase_id = p_purchase and not batch_is_unused(b.id);

  p_lines := coalesce(p_lines, '[]'::jsonb);
  if v_used + jsonb_array_length(p_lines) = 0 then
    raise exception 'Phiên đi chợ cần ít nhất một dòng. Muốn bỏ cả phiên thì bấm "Xóa cả phiên".';
  end if;

  p_bought_at := coalesce(p_bought_at, v_old);
  if p_bought_at <> v_old and v_used > 0 then
    raise exception 'Phiên đã có hàng dùng cho đơn nên không đổi ngày được.';
  end if;

  -- Dòng có id phải là lô chưa dùng của chính phiên này.
  select array_agg((e->>'id')::uuid) into v_kept
  from jsonb_array_elements(p_lines) e where nullif(e->>'id', '') is not null;
  v_kept := coalesce(v_kept, '{}');
  if exists (
    select 1 from unnest(v_kept) k
    where not exists (select 1 from stock_batches b where b.id = k and b.purchase_id = p_purchase)
       or not batch_is_unused(k)
  ) then
    raise exception 'Có dòng đã được dùng cho đơn hoặc không thuộc phiên này. Tải lại trang rồi sửa lại.';
  end if;

  update purchases set
    bought_at = p_bought_at,
    store = nullif(trim(p_store), ''),
    note = nullif(trim(p_note), '')
  where id = p_purchase;

  -- Xóa lô chưa dùng đã bị bỏ khỏi form.
  delete from stock_batches b
  where b.purchase_id = p_purchase and batch_is_unused(b.id) and not (b.id = any (v_kept));

  for l in select * from jsonb_array_elements(p_lines) loop
    if (l->>'qty')::numeric is null or (l->>'qty')::numeric <= 0 then
      raise exception 'Số lượng phải lớn hơn 0.';
    end if;
    if (l->>'total_price')::bigint is null or (l->>'total_price')::bigint < 0 then
      raise exception 'Tổng tiền không được âm.';
    end if;
    if nullif(l->>'id', '') is not null then
      update stock_batches set
        ingredient_id = (l->>'ingredient_id')::uuid,
        qty_in = (l->>'qty')::numeric,
        qty_left = (l->>'qty')::numeric,
        total_price = (l->>'total_price')::bigint,
        received_at = p_bought_at
      where id = (l->>'id')::uuid;
    else
      insert into stock_batches (purchase_id, ingredient_id, qty_in, total_price, qty_left, received_at)
      values (p_purchase, (l->>'ingredient_id')::uuid, (l->>'qty')::numeric,
              (l->>'total_price')::bigint, (l->>'qty')::numeric, p_bought_at);
    end if;
  end loop;
end $$;

-- Xóa cả phiên khi chưa lô nào được dùng.
create or replace function delete_purchase(p_purchase uuid) returns void
language plpgsql as $$
begin
  perform 1 from purchases where id = p_purchase for update;
  if not found then raise exception 'Không tìm thấy phiên đi chợ.'; end if;
  perform 1 from stock_batches where purchase_id = p_purchase for update;
  if exists (select 1 from stock_batches b where b.purchase_id = p_purchase and not batch_is_unused(b.id)) then
    raise exception 'Phiên đã có hàng dùng cho đơn nên không xóa được.';
  end if;
  delete from stock_batches where purchase_id = p_purchase;
  delete from purchases where id = p_purchase;
end $$;

grant execute on function update_purchase(uuid, timestamptz, text, text, jsonb), delete_purchase(uuid) to authenticated;
