-- Sửa FIFO: hai lô cùng giờ nhập (vd hai phiên đi chợ nhập liền nhau, giờ mặc định cùng phút)
-- trước đây xếp theo id (uuid ngẫu nhiên) nên có thể trừ lô mới trước lô cũ.
-- Thêm số thứ tự nhập `seq` (tăng dần, lô cũ được đánh số theo giờ nhập rồi id) và xếp received_at, seq.

alter table stock_batches add column seq bigint;
update stock_batches b set seq = r.n
from (select id, row_number() over (order by received_at, id) as n from stock_batches) r
where r.id = b.id;
create sequence stock_batches_seq_seq owned by stock_batches.seq;
select setval('stock_batches_seq_seq', coalesce((select max(seq) from stock_batches), 0) + 1, false);
alter table stock_batches alter column seq set default nextval('stock_batches_seq_seq');
alter table stock_batches alter column seq set not null;
drop index if exists stock_batches_fifo_idx;
create index stock_batches_fifo_idx on stock_batches (ingredient_id, received_at, seq) where qty_left > 0;
grant usage, select on sequence stock_batches_seq_seq to authenticated;

create or replace function consume_fifo(p_ingredient uuid, p_qty numeric, p_ref_type text, p_ref uuid)
returns numeric language plpgsql as $$
declare
  b record;
  v_take numeric;
  v_need numeric := p_qty;
  v_cost numeric := 0;
begin
  for b in
    select id, qty_left, unit_cost from stock_batches
    where ingredient_id = p_ingredient and qty_left > 0
    order by received_at, seq
    for update
  loop
    exit when v_need <= 0;
    v_take := least(b.qty_left, v_need);
    update stock_batches set qty_left = qty_left - v_take where id = b.id;
    insert into stock_moves (batch_id, ingredient_id, qty, unit_cost, ref_type, ref_id)
    values (b.id, p_ingredient, -v_take, b.unit_cost, p_ref_type, p_ref);
    v_cost := v_cost + v_take * b.unit_cost;
    v_need := v_need - v_take;
  end loop;
  if v_need > 0 then
    raise exception 'Thiếu tồn kho: % (còn thiếu %)',
      (select name from ingredients where id = p_ingredient), v_need;
  end if;
  return v_cost;
end $$;

create or replace function fifo_cost_preview(p_ingredient uuid, p_qty numeric) returns numeric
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
    order by received_at, seq
  loop
    exit when v_need <= 0;
    v_take := least(b.qty_left, v_need);
    v_cost := v_cost + v_take * b.unit_cost;
    v_need := v_need - v_take;
  end loop;
  if v_need > 0 then
    select unit_cost into v_last from stock_batches
    where ingredient_id = p_ingredient order by received_at desc, seq desc limit 1;
    if v_last is null then return null; end if;
    v_cost := v_cost + v_need * v_last;
  end if;
  return v_cost;
end $$;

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
    order by b.received_at, b.seq limit 1) as current_unit_cost,
  (select b.unit_cost from stock_batches b
    where b.ingredient_id = i.id
    order by b.received_at desc, b.seq desc limit 1) as last_unit_cost,
  coalesce((select sum(b.qty_left * b.unit_cost) from stock_batches b where b.ingredient_id = i.id), 0) as stock_value
from ingredients i;
