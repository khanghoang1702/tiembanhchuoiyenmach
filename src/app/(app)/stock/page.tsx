import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Drawer } from "@/components/drawer";
import { RowLink } from "@/components/row-link";
import { Badge, CARD, Empty, ErrorBox, NUM, PageHeader, Skeleton, Stat, TABLE, TABLE_WRAP, TD, TH, param } from "@/components/ui";
import { formatDateTimeVN, formatDateVN, formatQty, formatUnitCost, formatVnd } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { KIND_LABEL, type IngredientStock } from "@/lib/types";
import { HELP } from "@/components/help";

type SP = Promise<Record<string, string | string[] | undefined>>;
type StockRow = IngredientStock & { stock_value: number };

async function StockOverview({ searchParams }: { searchParams: SP }) {
  const selected = param(await searchParams, "id");
  const supabase = await createClient();
  const [{ data, error }, { data: possible }] = await Promise.all([
    supabase.from("ingredient_stock").select("*").eq("active", true).order("kind").order("name"),
    supabase.rpc("loaves_possible"),
  ]);
  if (error) return <ErrorBox message={error.message} />;
  const rows = (data ?? []) as StockRow[];
  const totalValue = rows.reduce((s, r) => s + Number(r.stock_value), 0);
  const lowCount = rows.filter((r) => r.low_stock_at !== null && Number(r.qty_on_hand) < Number(r.low_stock_at)).length;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {((possible ?? []) as { product_id: string; name: string; loaves: number | null; limiting: string | null }[]).map((p) => (
          <div key={p.product_id} className="rounded-2xl border border-line bg-card p-4 shadow-sm">
            <div className="text-sm text-muted">Còn làm được · {p.name}</div>
            <div className="mt-1 text-2xl font-bold">{p.loaves === null ? "—" : `${p.loaves} ổ`}</div>
            {p.limiting && p.loaves !== null && <div className="text-sm text-muted">Hết trước: {p.limiting}</div>}
            {p.loaves === null && <div className="text-sm text-muted">Chưa có công thức</div>}
          </div>
        ))}
        <Stat label="Giá trị tồn kho" value={formatVnd(totalValue)} />
        <Stat label="Sắp hết" value={lowCount} tone={lowCount ? "red" : undefined} />
      </div>

      {rows.length === 0 ? (
        <Empty>Chưa có nguyên liệu. <Link href="/ingredients" className="text-brand">Thêm nguyên liệu</Link>.</Empty>
      ) : (
        <div className={TABLE_WRAP}>
          <table className={TABLE}>
            <thead>
              <tr>
                <th className={TH}>Tên</th>
                <th className={TH}>Loại</th>
                <th className={`${TH} ${NUM}`}>Tồn</th>
                <th className={`${TH} ${NUM}`}>Báo khi dưới</th>
                <th className={`${TH} ${NUM}`}>Giá lô đang dùng</th>
                <th className={`${TH} ${NUM}`}>Giá trị tồn</th>
                <th className={TH}>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const low = r.low_stock_at !== null && Number(r.qty_on_hand) < Number(r.low_stock_at);
                const empty = Number(r.qty_on_hand) <= 0;
                return (
                  <RowLink key={r.id} href={`/stock?id=${r.id}`} active={r.id === selected}>
                    <td className={`${TD} font-semibold`}>{r.name}</td>
                    <td className={`${TD} text-muted`}>{KIND_LABEL[r.kind]}</td>
                    <td className={`${TD} ${NUM} ${low || empty ? "font-bold text-red-600" : ""}`}>{formatQty(r.qty_on_hand)} {r.unit}</td>
                    <td className={`${TD} ${NUM} text-muted`}>{r.low_stock_at === null ? "—" : formatQty(r.low_stock_at)}</td>
                    <td className={`${TD} ${NUM}`}>{r.current_unit_cost === null ? "—" : `${formatUnitCost(r.current_unit_cost)}/${r.unit}`}</td>
                    <td className={`${TD} ${NUM}`}>{formatVnd(r.stock_value)}</td>
                    <td className={TD}>{empty ? <Badge tone="red">Hết</Badge> : low ? <Badge tone="red">Sắp hết</Badge> : <Badge tone="green">Đủ</Badge>}</td>
                  </RowLink>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-sm text-muted">“Còn làm được” tính theo công thức hôm nay, chưa tính túi, muỗng.</p>
    </div>
  );
}

const REF_TEXT = { order: "Bán", cancel: "Hủy đơn, hoàn", waste: "Hao hụt" } as const;

async function StockDetail({ id }: { id: string }) {
  const supabase = await createClient();
  const [{ data: ing }, { data: batches }, { data: moves }] = await Promise.all([
    supabase.from("ingredients").select("id, name, unit").eq("id", id).maybeSingle(),
    supabase.from("stock_batches").select("id, purchase_id, qty_in, qty_left, unit_cost, received_at").eq("ingredient_id", id).gt("qty_left", 0).order("received_at").order("id"),
    supabase.from("stock_moves").select("id, qty, unit_cost, ref_type, ref_id, created_at").eq("ingredient_id", id).order("created_at", { ascending: false }).limit(30),
  ]);
  if (!ing) notFound();
  const orderIds = [...new Set((moves ?? []).filter((m) => m.ref_type !== "waste" && m.ref_id).map((m) => m.ref_id as string))];
  const { data: orders } = orderIds.length
    ? await supabase.from("orders").select("id, code").in("id", orderIds)
    : { data: [] as { id: string; code: number }[] };
  const codeOf = new Map((orders ?? []).map((o) => [o.id, o.code]));

  return (
    <div className="flex flex-col gap-5">
      <div className={CARD}>
        <div className="text-xl font-bold">{ing.name}</div>
        <Link href={`/ingredients?id=${ing.id}`} className="text-sm text-brand">Sửa nguyên liệu</Link>
      </div>

      <div>
        <h3 className="mb-2 font-semibold">Lô còn hàng (dùng theo thứ tự này)</h3>
        {(batches ?? []).length === 0 ? (
          <p className="text-muted">Hết hàng.</p>
        ) : (
          <div className={TABLE_WRAP}>
            <table className={TABLE}>
              <thead>
                <tr>
                  <th className={TH}>Ngày nhập</th>
                  <th className={`${TH} ${NUM}`}>Còn / nhập</th>
                  <th className={`${TH} ${NUM}`}>Đơn giá</th>
                </tr>
              </thead>
              <tbody>
                {(batches ?? []).map((b) => (
                  <RowLink key={b.id} href={`/purchases?id=${b.purchase_id}`}>
                    <td className={TD}>{formatDateVN(b.received_at)}</td>
                    <td className={`${TD} ${NUM}`}>{formatQty(b.qty_left)} / {formatQty(b.qty_in)} {ing.unit}</td>
                    <td className={`${TD} ${NUM}`}>{formatUnitCost(b.unit_cost)}</td>
                  </RowLink>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <h3 className="mb-2 font-semibold">Biến động gần đây</h3>
        {(moves ?? []).length === 0 ? (
          <p className="text-muted">Chưa có biến động.</p>
        ) : (
          <div className={TABLE_WRAP}>
            <table className={TABLE}>
              <thead>
                <tr>
                  <th className={TH}>Lúc</th>
                  <th className={TH}>Việc</th>
                  <th className={`${TH} ${NUM}`}>Số lượng</th>
                </tr>
              </thead>
              <tbody>
                {(moves ?? []).map((m) => {
                  const code = m.ref_id ? codeOf.get(m.ref_id) : undefined;
                  const text = REF_TEXT[m.ref_type as keyof typeof REF_TEXT];
                  return (
                    <tr key={m.id}>
                      <td className={`${TD} whitespace-nowrap text-muted`}>{formatDateTimeVN(m.created_at)}</td>
                      <td className={TD}>
                        {code ? <Link href={`/orders?id=${m.ref_id}`} className="text-brand">{text} #{code}</Link> : text}
                      </td>
                      <td className={`${TD} ${NUM} ${Number(m.qty) < 0 ? "text-red-600" : "text-green-700"}`}>
                        {Number(m.qty) > 0 ? "+" : ""}{formatQty(m.qty)} {ing.unit}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

async function StockDrawer({ searchParams }: { searchParams: SP }) {
  const id = param(await searchParams, "id");
  if (!id) return null;
  return (
    <Drawer title="Tồn kho" closeHref="/stock">
      <Suspense key={id} fallback={<Skeleton rows={6} />}>
        <StockDetail id={id} />
      </Suspense>
    </Drawer>
  );
}

export default function StockPage({ searchParams }: PageProps<"/stock">) {
  return (
    <section>
      <PageHeader title="Kho" subtitle="Còn bao nhiêu hàng. Bấm một dòng để xem chi tiết." help={HELP.stock} />
      <Suspense fallback={<Skeleton rows={6} />}>
        <StockOverview searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <StockDrawer searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
