import Link from "next/link";
import { Suspense } from "react";
import { Badge, ErrorBox, LinkButton, NUM, PageHeader, Skeleton, Stat, TABLE, TABLE_WRAP, TD, TH } from "@/components/ui";
import { formatDateTimeVN, formatPlainDate, formatQty, formatVnd, todayVN } from "@/lib/format";
import { ORDER_SELECT, vnDayRange, type OrderRow } from "@/lib/orders";
import { createClient } from "@/lib/supabase/server";
import type { IngredientStock } from "@/lib/types";
import { HELP } from "@/components/help";

async function Today() {
  const supabase = await createClient();
  const today = todayVN();
  const [from, to] = vnDayRange(today);
  const [{ data, error, status }, { data: unpaid }, { data: stock }, { data: possible }] = await Promise.all([
    supabase.from("orders").select(ORDER_SELECT).eq("status", "confirmed").gte("sold_at", from).lt("sold_at", to),
    supabase.from("orders").select("id, code, sold_at, subtotal, ship_fee, paid_amount").eq("status", "confirmed").eq("pay_status", "unpaid").order("sold_at"),
    supabase.from("ingredient_stock").select("*").eq("active", true),
    supabase.rpc("loaves_possible"),
  ]);
  if (error) {
    return <ErrorBox message={`Chưa đọc được dữ liệu (HTTP ${status}${error.code ? `, mã ${error.code}` : ""}): ${error.message || "không có thông báo"}`} />;
  }
  const orders = (data ?? []) as unknown as OrderRow[];
  const loaves = orders.flatMap((o) => o.order_items).filter((i) => i.line_kind !== "gift").reduce((s, i) => s + i.qty, 0);
  const gifts = orders.flatMap((o) => o.order_items).filter((i) => i.line_kind === "gift").reduce((s, i) => s + i.qty, 0);
  const revenue = orders.reduce((s, o) => s + Number(o.subtotal), 0);
  const profit = orders.reduce((s, o) => s + Number(o.profit), 0);
  const low = ((stock ?? []) as IngredientStock[]).filter((r) => r.low_stock_at !== null && Number(r.qty_on_hand) < Number(r.low_stock_at));

  return (
    <div className="flex flex-col gap-6">
      <p className="-mt-3 text-muted">{formatPlainDate(today)}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Số ổ bán" value={`${loaves}${gifts ? ` (+${gifts} tặng)` : ""}`} />
        <Stat label="Doanh thu bánh" value={formatVnd(revenue)} />
        <Stat label="Lãi đơn" value={formatVnd(profit)} tone={profit < 0 ? "red" : "green"} />
        <Stat label="Số đơn" value={orders.length} />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div>
          <h2 className="mb-2 text-lg font-semibold">Chờ chuyển khoản ({(unpaid ?? []).length})</h2>
          {(unpaid ?? []).length === 0 ? (
            <p className="text-muted">Không có đơn nào chờ.</p>
          ) : (
            <div className={TABLE_WRAP}>
              <table className={TABLE}>
                <tbody>
                  {(unpaid ?? []).map((o) => (
                    <tr key={o.id}>
                      <td className={TD}><Link href={`/orders?id=${o.id}`} className="font-semibold text-brand">#{o.code}</Link></td>
                      <td className={`${TD} text-muted`}>{formatDateTimeVN(o.sold_at)}</td>
                      <td className={`${TD} ${NUM}`}>{formatVnd(Number(o.subtotal) + Number(o.ship_fee) - Number(o.paid_amount))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div>
          <h2 className="mb-2 text-lg font-semibold">Kho</h2>
          <div className={TABLE_WRAP}>
            <table className={TABLE}>
              <thead>
                <tr><th className={TH}>Cảnh báo</th><th className={`${TH} ${NUM}`}>Còn</th></tr>
              </thead>
              <tbody>
                {((possible ?? []) as { product_id: string; name: string; loaves: number | null }[]).map((p) => (
                  <tr key={p.product_id}>
                    <td className={TD}>Còn làm được · {p.name}</td>
                    <td className={`${TD} ${NUM} font-semibold`}>{p.loaves === null ? "—" : `${p.loaves} ổ`}</td>
                  </tr>
                ))}
                {low.map((r) => (
                  <tr key={r.id}>
                    <td className={TD}><Link href={`/stock?id=${r.id}`} className="text-brand">{r.name}</Link> <Badge tone="red">Sắp hết</Badge></td>
                    <td className={`${TD} ${NUM} text-red-600`}>{formatQty(r.qty_on_hand)} {r.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <section>
      <PageHeader title="Hôm nay" help={HELP.home} action={<LinkButton href="/sell">+ Bán</LinkButton>} />
      <Suspense fallback={<Skeleton rows={4} />}>
        <Today />
      </Suspense>
    </section>
  );
}
