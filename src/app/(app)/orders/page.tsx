import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { Drawer } from "@/components/drawer";
import { RowLink } from "@/components/row-link";
import {
  BTN, BTN_DANGER, BTN_GHOST, Badge, CARD, Empty, ErrorBox, INPUT, LinkButton, NUM, PageHeader, Skeleton,
  TABLE, TABLE_WRAP, TD, TH, param,
} from "@/components/ui";
import { formatDateTimeVN, formatVnd } from "@/lib/format";
import { KIND_TEXT, ORDER_SELECT, itemsSummary, statusOf, vnDayRange, type OrderRow } from "@/lib/orders";
import { createClient } from "@/lib/supabase/server";
import { cancelOrder, markPaid, newPaymentLink, recheckPayment } from "./actions";
import { PaymentPanel, type LinkView } from "./payment-panel";
import { HELP } from "@/components/help";

type SP = Promise<Record<string, string | string[] | undefined>>;

function hrefWith(day: string, id?: string) {
  const q = new URLSearchParams();
  if (day) q.set("day", day);
  if (id) q.set("id", id);
  const s = q.toString();
  return s ? `/orders?${s}` : "/orders";
}

async function OrderTable({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(param(sp, "day")) ? param(sp, "day") : "";
  const selected = param(sp, "id");
  const supabase = await createClient();
  let q = supabase.from("orders").select(ORDER_SELECT).order("sold_at", { ascending: false }).limit(200);
  if (day) {
    const [from, to] = vnDayRange(day);
    q = q.gte("sold_at", from).lt("sold_at", to);
  }
  const { data, error } = await q;
  if (error) return <ErrorBox message={error.message} />;
  const rows = (data ?? []) as unknown as OrderRow[];

  const live = rows.filter((o) => o.status === "confirmed");
  const revenue = live.reduce((s, o) => s + Number(o.subtotal) + Number(o.ship_fee), 0);
  const profit = live.reduce((s, o) => s + Number(o.profit), 0);

  return (
    <>
      <form className="mb-4 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm font-medium text-muted">
          Ngày
          <input type="date" name="day" defaultValue={day} className={`${INPUT} w-auto`} />
        </label>
        <button className={BTN_GHOST}>Lọc</button>
        {day && <Link href="/orders" className={BTN_GHOST}>Bỏ lọc</Link>}
        <span className="ml-auto text-muted">
          {live.length} đơn · thu {formatVnd(revenue)} · lãi <b className="text-foreground">{formatVnd(profit)}</b>
        </span>
      </form>
      {rows.length === 0 ? (
        <Empty>{day ? "Không có đơn trong ngày này." : "Chưa có đơn nào."}</Empty>
      ) : (
        <div className={TABLE_WRAP}>
          <table className={TABLE}>
            <thead>
              <tr>
                <th className={TH}>Mã</th>
                <th className={TH}>Khách</th>
                <th className={TH}>Giờ bán</th>
                <th className={TH}>Bánh</th>
                <th className={TH}>Trả bằng</th>
                <th className={`${TH} ${NUM}`}>Khách trả</th>
                <th className={`${TH} ${NUM}`}>Lãi</th>
                <th className={TH}>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => {
                const st = statusOf(o);
                const off = o.status === "cancelled";
                return (
                  <RowLink key={o.id} href={hrefWith(day, o.id)} active={o.id === selected}>
                    <td className={`${TD} font-semibold ${off ? "text-muted line-through" : ""}`}>#{o.code}</td>
                    <td className={TD}>{o.customer_name ?? "—"}</td>
                    <td className={`${TD} whitespace-nowrap`}>{formatDateTimeVN(o.sold_at)}</td>
                    <td className={`${TD} max-w-sm`}>{itemsSummary(o.order_items)}</td>
                    <td className={`${TD} text-muted`}>{o.payment_method === "bank" ? "Chuyển khoản" : "Tiền mặt"}</td>
                    <td className={`${TD} ${NUM}`}>{formatVnd(Number(o.subtotal) + Number(o.ship_fee))}</td>
                    <td className={`${TD} ${NUM} font-semibold ${off ? "text-muted" : Number(o.profit) < 0 ? "text-red-600" : "text-green-700"}`}>
                      {formatVnd(o.profit)}
                    </td>
                    <td className={TD}><Badge tone={st.tone}>{st.text}</Badge></td>
                  </RowLink>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Line({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className={`flex justify-between ${muted ? "text-muted" : ""}`}>
      <span>{label}</span>
      <span className={`tabular-nums ${strong ? "text-lg font-bold" : ""}`}>{value}</span>
    </div>
  );
}


const LINK_SELECT = "status, order_code, amount, description, qr_code, checkout_url, expires_at, account_number, account_name, bin, error";
type LinkRow = { status: string; error: string | null } & LinkView;

/** Khu chuyển khoản của đơn chưa thu: mã QR payOS, tạo mã mới, kiểm tra lại, ghi tay. */
function BankPayment({ orderId, orderNo, due, link }: { orderId: string; orderNo: number; due: number; link: LinkRow | null }) {
  const usable = link && link.status === "PENDING" && link.qr_code && Number(link.amount) === due;
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      {usable ? (
        <PaymentPanel link={link} orderNo={orderNo} />
      ) : (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">
          {!link ? "Đơn chưa có mã QR." : link.status === "FAILED" ? `Chưa tạo được mã QR. ${link.error ?? ""}` : link.status === "PENDING" ? `Mã cũ là ${formatVnd(link.amount)}, đơn còn nợ ${formatVnd(due)}. Tạo mã mới cho đúng số tiền.` : link.status === "UNDERPAID" ? `Khách mới trả một phần. Còn nợ ${formatVnd(due)}.` : "Mã QR đã hết hạn hoặc đã hủy."}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <ActionForm action={newPaymentLink.bind(null, orderId)} submitLabel={usable ? "Tạo mã mới" : `Tạo mã QR ${formatVnd(due)}`} pendingLabel="Đang tạo..." buttonClass={`${usable ? BTN_GHOST : BTN} w-full`} className="flex flex-col gap-2" confirmText={usable ? "Mã hiện tại sẽ bị hủy. Tạo mã mới?" : undefined} />
        <ActionForm action={recheckPayment.bind(null, orderId)} submitLabel="Kiểm tra lại" pendingLabel="Đang hỏi payOS..." buttonClass={`${BTN_GHOST} w-full`} className="flex flex-col gap-2" />
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted">Khách đã chuyển nhưng app chưa báo?</summary>
        <div className="mt-2 flex flex-col gap-2">
          <p className="text-muted">Bấm “Kiểm tra lại” trước. Nếu khách chuyển thẳng vào tài khoản (không qua mã QR) thì ghi tay:</p>
          <ActionForm action={markPaid.bind(null, orderId)} submitLabel={`Ghi tay: đã nhận ${formatVnd(due)}`} buttonClass={BTN_GHOST} confirmText="Xác nhận đã nhận đủ tiền?" />
        </div>
      </details>
    </div>
  );
}

async function OrderDetail({ id }: { id: string }) {
  const supabase = await createClient();
  const [{ data }, { data: payments }, { data: link }] = await Promise.all([
    supabase.from("orders").select(ORDER_SELECT).eq("id", id).maybeSingle(),
    supabase.from("payments").select("id, method, amount, paid_at").eq("order_id", id).order("paid_at"),
    supabase.from("payment_links").select(LINK_SELECT).eq("order_id", id).neq("status", "REPLACED")
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!data) notFound();
  const o = data as unknown as OrderRow;
  const st = statusOf(o);
  const giftCogs = o.order_items.filter((i) => i.line_kind === "gift").reduce((s, i) => s + Number(i.cogs), 0);
  const total = Number(o.subtotal) + Number(o.ship_fee);
  const soldDep = o.order_items.filter((i) => i.line_kind !== "gift").reduce((s, i) => s + Number(i.depreciation), 0);
  const bagCogs = Number(o.cogs) - o.order_items.filter((i) => i.line_kind !== "gift").reduce((s, i) => s + Number(i.cogs), 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-2xl font-bold">Đơn #{o.code}{o.customer_name ? ` · ${o.customer_name}` : ""}</div>
          <div className="text-muted">{formatDateTimeVN(o.sold_at)}</div>
        </div>
        <Badge tone={st.tone}>{st.text}</Badge>
      </div>
      {o.note && <p className={CARD}>{o.note}</p>}

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={TH}>Bánh</th>
              <th className={`${TH} ${NUM}`}>SL</th>
              <th className={`${TH} ${NUM}`}>Tiền</th>
              <th className={`${TH} ${NUM}`}>Giá vốn</th>
            </tr>
          </thead>
          <tbody>
            {o.order_items.map((i, idx) => (
              <tr key={idx}>
                <td className={TD}>
                  {i.products?.name} {i.line_kind !== "single" && <Badge tone={i.line_kind === "gift" ? "amber" : "brand"}>{KIND_TEXT[i.line_kind]}</Badge>}
                </td>
                <td className={`${TD} ${NUM}`}>{i.qty}</td>
                <td className={`${TD} ${NUM}`}>{formatVnd(i.line_total)}</td>
                <td className={`${TD} ${NUM} text-muted`}>{formatVnd(i.cogs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={`${CARD} flex flex-col gap-1.5`}>
        <Line label="Tiền bánh" value={formatVnd(o.subtotal)} />
        {Number(o.ship_fee) > 0 && <Line label="Ship thu khách" value={formatVnd(o.ship_fee)} />}
        <Line label="Khách trả" value={formatVnd(total)} strong />
        <hr className="my-1 border-line" />
        <Line label="Giá vốn bánh bán" value={`−${formatVnd(Number(o.cogs) - bagCogs)}`} muted />
        {soldDep > 0 && <Line label="· trong đó khấu hao thiết bị" value={formatVnd(soldDep)} muted />}
        {o.extras.map((x) => (
          <Line key={x.ingredient_id} label={`${x.name} (${x.qty})`} value={`−${formatVnd(x.cogs)}`} muted />
        ))}
        {o.bags_used > 0 && <Line label={`Túi xách (${o.bags_used})`} value={`−${formatVnd(bagCogs)}`} muted />}
        {Number(o.ship_cost) > 0 && <Line label={`Chi phí ship${o.ship_mode === "pack" ? " (gói)" : ""}`} value={`−${formatVnd(o.ship_cost)}`} muted />}
        <Line label="Lãi đơn" value={formatVnd(o.profit)} strong />
        {giftCogs > 0 && <Line label="Giá vốn bánh tặng (tính vào chi phí kỳ)" value={formatVnd(giftCogs)} muted />}
      </div>

      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex justify-between">
          <span className="font-semibold">Thanh toán: {o.payment_method === "bank" ? "Chuyển khoản" : "Tiền mặt"}</span>
          <span>Đã thu {formatVnd(o.paid_amount)}</span>
        </div>
        {(payments ?? []).map((p) => (
          <div key={p.id} className="flex justify-between text-sm text-muted">
            <span>{formatDateTimeVN(p.paid_at)} · {p.method === "bank" ? "chuyển khoản" : "tiền mặt"}</span>
            <span>{formatVnd(p.amount)}</span>
          </div>
        ))}
        {o.status === "confirmed" && o.pay_status === "unpaid" && o.payment_method === "bank" && (
          <BankPayment orderId={o.id} orderNo={o.code} due={total - Number(o.paid_amount)} link={link as LinkRow | null} />
        )}
        {o.status === "confirmed" && o.pay_status === "unpaid" && o.payment_method === "cash" && (
          <ActionForm action={markPaid.bind(null, o.id)} submitLabel={`Đã nhận ${formatVnd(total - Number(o.paid_amount))}`} buttonClass={BTN} confirmText="Xác nhận đã nhận đủ tiền?" />
        )}
      </div>

      {o.status === "confirmed" && (
        <ActionForm
          action={cancelOrder.bind(null, o.id)}
          submitLabel="Hủy đơn (hoàn kho)"
          pendingLabel="Đang hủy..."
          buttonClass={BTN_DANGER}
          confirmText={`Hủy đơn #${o.code}? Nguyên liệu, hộp, túi, muỗng sẽ được hoàn về đúng lô.${o.paid_amount > 0 ? " Đơn đã thu tiền sẽ được đánh dấu cần hoàn tiền tay." : ""}`}
        />
      )}
    </div>
  );
}

async function OrderDrawer({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const id = param(sp, "id");
  if (!id) return null;
  return (
    <Drawer title="Chi tiết đơn" closeHref={hrefWith(param(sp, "day"))}>
      <Suspense key={id} fallback={<Skeleton rows={6} />}>
        <OrderDetail id={id} />
      </Suspense>
    </Drawer>
  );
}

export default function OrdersPage({ searchParams }: PageProps<"/orders">) {
  return (
    <section>
      <PageHeader title="Đơn" subtitle="Bấm một đơn để xem chi tiết, hủy hoặc ghi nhận tiền." help={HELP.orders} action={<LinkButton href="/sell">+ Bán</LinkButton>} />
      <Suspense fallback={<Skeleton rows={6} />}>
        <OrderTable searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <OrderDrawer searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
