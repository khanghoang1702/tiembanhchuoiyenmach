import { Suspense } from "react";
import { RowLink } from "@/components/row-link";
import { Badge, Empty, ErrorBox, NUM, PageHeader, Skeleton, Stat, TABLE, TABLE_WRAP, TD, TH } from "@/components/ui";
import { formatDateTimeVN, formatVnd } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { HELP } from "@/components/help";

type PaymentRow = { id: string; method: "bank" | "cash"; amount: number; paid_at: string; payment_link_id: string | null; orders: { id: string; code: number } | null };
type EventRow = { id: string; order_code: number | null; amount: number; paid_at: string | null; external_id: string; result: string | null };
type DueRow = { id: string; code: number; sold_at: string; subtotal: number; ship_fee: number; paid_amount: number; pay_status: string; status: string };

async function Payments() {
  const supabase = await createClient();
  const [{ data: payments, error }, { data: unmatched }, { data: due }] = await Promise.all([
    supabase.from("payments").select("id, method, amount, paid_at, payment_link_id, orders(id, code)").order("paid_at", { ascending: false }).limit(50),
    supabase.from("payment_events").select("id, order_code, amount, paid_at, external_id, result").eq("result", "unmatched").order("created_at", { ascending: false }).limit(20),
    supabase.from("orders").select("id, code, sold_at, subtotal, ship_fee, paid_amount, pay_status, status")
      .or("and(status.eq.confirmed,pay_status.eq.unpaid,payment_method.eq.bank),pay_status.eq.refund_needed").order("sold_at"),
  ]);
  if (error) return <ErrorBox message={error.message} />;
  const rows = (payments ?? []) as unknown as PaymentRow[];
  const dues = (due ?? []) as DueRow[];
  const waiting = dues.filter((o) => o.pay_status === "unpaid");
  const refunds = dues.filter((o) => o.pay_status === "refund_needed");
  const waitingTotal = waiting.reduce((s, o) => s + Number(o.subtotal) + Number(o.ship_fee) - Number(o.paid_amount), 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="Chờ chuyển khoản" value={`${waiting.length} đơn · ${formatVnd(waitingTotal)}`} />
        <Stat label="Cần hoàn tiền" value={refunds.length} tone={refunds.length ? "red" : undefined} />
        <Stat label="Tiền vào chưa khớp đơn" value={(unmatched ?? []).length} tone={(unmatched ?? []).length ? "red" : undefined} />
      </div>

      {dues.length > 0 && (
        <div>
          <h2 className="mb-2 text-lg font-semibold">Cần xử lý</h2>
          <div className={TABLE_WRAP}>
            <table className={TABLE}>
              <thead><tr><th className={TH}>Đơn</th><th className={TH}>Giờ bán</th><th className={`${TH} ${NUM}`}>Còn nợ / đã thu</th><th className={TH}>Trạng thái</th></tr></thead>
              <tbody>
                {dues.map((o) => (
                  <RowLink key={o.id} href={`/orders?id=${o.id}`}>
                    <td className={`${TD} font-semibold`}>#{o.code}</td>
                    <td className={TD}>{formatDateTimeVN(o.sold_at)}</td>
                    <td className={`${TD} ${NUM}`}>{o.pay_status === "refund_needed" ? formatVnd(o.paid_amount) : formatVnd(Number(o.subtotal) + Number(o.ship_fee) - Number(o.paid_amount))}</td>
                    <td className={TD}>{o.pay_status === "refund_needed" ? <Badge tone="red">Hủy, cần hoàn tiền</Badge> : <Badge tone="amber">Chờ chuyển khoản</Badge>}</td>
                  </RowLink>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(unmatched ?? []).length > 0 && (
        <div>
          <h2 className="mb-2 text-lg font-semibold">Tiền vào chưa khớp đơn</h2>
          <p className="mb-2 text-sm text-muted">payOS báo có tiền nhưng mã không thuộc đơn nào (vd lúc đăng ký webhook payOS gửi thử). Đối chiếu sao kê rồi ghi tay vào đơn nếu cần.</p>
          <div className={TABLE_WRAP}>
            <table className={TABLE}>
              <thead><tr><th className={TH}>Lúc</th><th className={TH}>Mã payOS</th><th className={TH}>Mã giao dịch</th><th className={`${TH} ${NUM}`}>Số tiền</th></tr></thead>
              <tbody>
                {(unmatched as EventRow[]).map((e) => (
                  <tr key={e.id}>
                    <td className={TD}>{e.paid_at ? formatDateTimeVN(e.paid_at) : "—"}</td>
                    <td className={TD}>{e.order_code ?? "—"}</td>
                    <td className={`${TD} break-all`}>{e.external_id}</td>
                    <td className={`${TD} ${NUM}`}>{formatVnd(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div>
        <h2 className="mb-2 text-lg font-semibold">Tiền vào gần đây</h2>
        {rows.length === 0 ? (
          <Empty>Chưa có khoản thu nào.</Empty>
        ) : (
          <div className={TABLE_WRAP}>
            <table className={TABLE}>
              <thead><tr><th className={TH}>Lúc</th><th className={TH}>Đơn</th><th className={TH}>Cách trả</th><th className={`${TH} ${NUM}`}>Số tiền</th></tr></thead>
              <tbody>
                {rows.map((p) => (
                  <RowLink key={p.id} href={`/orders?id=${p.orders?.id}`}>
                    <td className={TD}>{formatDateTimeVN(p.paid_at)}</td>
                    <td className={`${TD} font-semibold`}>#{p.orders?.code}</td>
                    <td className={TD}>
                      {p.method === "cash" ? "Tiền mặt" : p.payment_link_id ? <Badge tone="green">Chuyển khoản · payOS</Badge> : "Chuyển khoản · ghi tay"}
                    </td>
                    <td className={`${TD} ${NUM} font-semibold`}>{formatVnd(p.amount)}</td>
                  </RowLink>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <section>
      <PageHeader title="Thanh toán" subtitle="Tiền vào, đơn chờ chuyển khoản, đơn cần hoàn tiền." help={HELP.payments} />
      <Suspense fallback={<Skeleton rows={6} />}>
        <Payments />
      </Suspense>
    </section>
  );
}
