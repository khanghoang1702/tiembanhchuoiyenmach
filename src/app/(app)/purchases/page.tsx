import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { Drawer } from "@/components/drawer";
import { RowLink } from "@/components/row-link";
import {
  BTN_DANGER, BTN_GHOST, CARD, Empty, ErrorBox, INPUT, LABEL, LinkButton, NUM, PageHeader, Skeleton,
  TABLE, TABLE_WRAP, TD, TH, param,
} from "@/components/ui";
import { datetimeLocalVN, formatDateTimeVN, formatQty, formatUnitCost, formatVnd } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { Ingredient } from "@/lib/types";
import { deleteBatch, updateBatch } from "./actions";
import { PurchaseForm } from "./purchase-form";
import { HELP } from "@/components/help";

type SP = Promise<Record<string, string | string[] | undefined>>;

type Row = {
  id: string;
  bought_at: string;
  store: string | null;
  stock_batches: { total_price: number; ingredients: { name: string } | null }[];
};

async function PurchaseTable({ searchParams }: { searchParams: SP }) {
  const selected = param(await searchParams, "id");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("purchases")
    .select("id, bought_at, store, stock_batches(total_price, ingredients(name))")
    .order("bought_at", { ascending: false })
    .limit(100);
  if (error) return <ErrorBox message={error.message} />;
  const rows = (data ?? []) as unknown as Row[];
  if (rows.length === 0) return <Empty>Chưa có lần đi chợ nào. Bấm “+ Nhập phiên đi chợ”.</Empty>;

  return (
    <div className={TABLE_WRAP}>
      <table className={TABLE}>
        <thead>
          <tr>
            <th className={TH}>Ngày giờ</th>
            <th className={TH}>Nơi mua</th>
            <th className={TH}>Mặt hàng</th>
            <th className={`${TH} ${NUM}`}>Số lô</th>
            <th className={`${TH} ${NUM}`}>Tổng</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const total = p.stock_batches.reduce((s, b) => s + Number(b.total_price), 0);
            const names = p.stock_batches.map((b) => b.ingredients?.name).filter(Boolean).join(", ");
            return (
              <RowLink key={p.id} href={`/purchases?id=${p.id}`} active={p.id === selected}>
                <td className={`${TD} whitespace-nowrap font-semibold`}>{formatDateTimeVN(p.bought_at)}</td>
                <td className={`${TD} text-muted`}>{p.store ?? "—"}</td>
                <td className={`${TD} max-w-xs truncate`}>{names}</td>
                <td className={`${TD} ${NUM}`}>{p.stock_batches.length}</td>
                <td className={`${TD} ${NUM} font-semibold`}>{formatVnd(total)}</td>
              </RowLink>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type BatchRow = {
  id: string;
  qty_in: number;
  qty_left: number;
  total_price: number;
  unit_cost: number;
  ingredients: { name: string; unit: string } | null;
};

async function PurchaseDetail({ id }: { id: string }) {
  const supabase = await createClient();
  const { data: p } = await supabase
    .from("purchases")
    .select("id, bought_at, store, note, stock_batches(id, qty_in, qty_left, total_price, unit_cost, received_at, ingredients(name, unit))")
    .eq("id", id)
    .order("received_at", { referencedTable: "stock_batches" })
    .maybeSingle();
  if (!p) notFound();

  const batches = p.stock_batches as unknown as BatchRow[];
  // Lô có dòng truy vết là đã dùng (kể cả đã hoàn đủ sau khi hủy đơn).
  const { data: moved } = await supabase.from("stock_moves").select("batch_id").in("batch_id", batches.map((b) => b.id));
  const usedIds = new Set((moved ?? []).map((m) => m.batch_id as string));
  const total = batches.reduce((s, b) => s + Number(b.total_price), 0);

  return (
    <div className="flex flex-col gap-4">
      <div className={CARD}>
        <div className="text-lg font-semibold">{formatDateTimeVN(p.bought_at)}</div>
        {p.store && <div className="text-muted">{p.store}</div>}
        {p.note && <div className="mt-1">{p.note}</div>}
        <div className="mt-2 flex justify-between text-lg">
          <span>Tổng</span>
          <b>{formatVnd(total)}</b>
        </div>
      </div>

      {batches.map((b) => {
        const unit = b.ingredients?.unit ?? "";
        const used = usedIds.has(b.id) || Number(b.qty_left) !== Number(b.qty_in);
        return (
          <div key={b.id} className={`${CARD} flex flex-col gap-3`}>
            <div className="flex justify-between gap-2">
              <span className="text-lg font-semibold">{b.ingredients?.name}</span>
              <span className="font-semibold">{formatUnitCost(b.unit_cost)} / {unit}</span>
            </div>
            {used ? (
              <p className="text-muted">
                {formatQty(b.qty_in)} {unit} · {formatVnd(b.total_price)} · còn {formatQty(b.qty_left)} {unit}
                <br />
                <span className="text-sm">Lô đã dùng nên không sửa, xóa được.</span>
              </p>
            ) : (
              <div className="grid grid-cols-[1fr_auto] items-end gap-2">
                <ActionForm action={updateBatch.bind(null, b.id)} submitLabel="Lưu" buttonClass={BTN_GHOST} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                  <label className={LABEL}>
                    Số lượng ({unit})
                    <input name="qty" inputMode="decimal" defaultValue={Number(b.qty_in)} className={INPUT} />
                  </label>
                  <label className={LABEL}>
                    Tổng tiền (đ)
                    <input name="total_price" inputMode="numeric" defaultValue={Number(b.total_price)} className={INPUT} />
                  </label>
                </ActionForm>
                <ActionForm
                  action={deleteBatch.bind(null, b.id)}
                  submitLabel="Xóa"
                  pendingLabel="..."
                  buttonClass={BTN_DANGER}
                  confirmText={`Xóa lô ${b.ingredients?.name}?`}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

async function NewPurchase() {
  const supabase = await createClient();
  const { data } = await supabase.from("ingredients").select("*").eq("active", true).order("kind").order("name");
  const ingredients = (data ?? []) as Ingredient[];
  if (ingredients.length === 0) return <p className="text-muted">Chưa có nguyên liệu. Thêm ở trang Nguyên liệu trước.</p>;
  return <PurchaseForm ingredients={ingredients} defaultTime={datetimeLocalVN()} />;
}

async function PurchaseDrawer({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const id = param(sp, "id");
  if (param(sp, "new")) {
    return (
      <Drawer title="Nhập phiên đi chợ" closeHref="/purchases">
        <Suspense fallback={<Skeleton rows={5} />}>
          <NewPurchase />
        </Suspense>
      </Drawer>
    );
  }
  if (!id) return null;
  return (
    <Drawer title="Phiên đi chợ" closeHref="/purchases">
      <Suspense key={id} fallback={<Skeleton rows={5} />}>
        <PurchaseDetail id={id} />
      </Suspense>
    </Drawer>
  );
}

export default function PurchasesPage({ searchParams }: PageProps<"/purchases">) {
  return (
    <section>
      <PageHeader
        title="Đi chợ"
        subtitle="Mỗi lần nhập hàng là một lô, giữ giá riêng của lần đó."
        help={HELP.purchases}
        action={<LinkButton href="/purchases?new=1">+ Nhập phiên đi chợ</LinkButton>}
      />
      <Suspense fallback={<Skeleton rows={6} />}>
        <PurchaseTable searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <PurchaseDrawer searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
