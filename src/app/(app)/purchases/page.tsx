import { notFound } from "next/navigation";
import { Suspense } from "react";
import Link from "next/link";
import { Drawer } from "@/components/drawer";
import { RowLink } from "@/components/row-link";
import {
  BTN, CARD, Empty, ErrorBox, LinkButton, NUM, PageHeader, Skeleton,
  TABLE, TABLE_WRAP, TD, TH, param,
} from "@/components/ui";
import { datetimeLocalVN, formatDateTimeVN, formatQty, formatUnitCost, formatVnd } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { Ingredient } from "@/lib/types";
import { PurchaseForm, type PurchaseInitial } from "./purchase-form";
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
  ingredient_id: string;
  qty_in: number;
  qty_left: number;
  total_price: number;
  unit_cost: number;
  ingredients: { name: string; unit: string } | null;
};

async function loadPurchase(id: string) {
  const supabase = await createClient();
  const { data: p } = await supabase
    .from("purchases")
    .select("id, bought_at, store, note, stock_batches(id, ingredient_id, qty_in, qty_left, total_price, unit_cost, received_at, seq, ingredients(name, unit))")
    .eq("id", id)
    .order("received_at", { referencedTable: "stock_batches" })
    .order("seq", { referencedTable: "stock_batches" })
    .maybeSingle();
  if (!p) notFound();
  const batches = p.stock_batches as unknown as BatchRow[];
  // Lô có dòng truy vết là đã dùng (kể cả đã hoàn đủ sau khi hủy đơn).
  const { data: moved } = await supabase.from("stock_moves").select("batch_id").in("batch_id", batches.map((b) => b.id));
  const usedIds = new Set((moved ?? []).map((m) => m.batch_id as string));
  const isUsed = (b: BatchRow) => usedIds.has(b.id) || Number(b.qty_left) !== Number(b.qty_in);
  return { p, batches, isUsed };
}

async function PurchaseDetail({ id }: { id: string }) {
  const { p, batches, isUsed } = await loadPurchase(id);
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
        return (
          <div key={b.id} className={`${CARD} flex flex-col gap-1`}>
            <div className="flex justify-between gap-2">
              <span className="text-lg font-semibold">{b.ingredients?.name}</span>
              <span className="font-semibold">{formatUnitCost(b.unit_cost)} / {unit}</span>
            </div>
            <p className="text-muted">
              {formatQty(b.qty_in)} {unit} · {formatVnd(b.total_price)} · còn {formatQty(b.qty_left)} {unit}
              {isUsed(b) && <span className="text-sm"> · đã dùng cho đơn</span>}
            </p>
          </div>
        );
      })}

      <Link href={`/purchases?id=${p.id}&edit=1`} scroll={false} className={BTN}>
        Sửa phiên này
      </Link>
    </div>
  );
}

async function EditPurchase({ id }: { id: string }) {
  const { p, batches, isUsed } = await loadPurchase(id);
  const supabase = await createClient();
  const { data } = await supabase.from("ingredients").select("*").order("kind").order("name");
  const initial: PurchaseInitial = {
    id: p.id,
    bought_at: datetimeLocalVN(new Date(p.bought_at)),
    store: p.store ?? "",
    note: p.note ?? "",
    lines: batches
      .filter((b) => !isUsed(b))
      .map((b) => ({ id: b.id, ingredient_id: b.ingredient_id, qty: b.qty_in, total_price: b.total_price })),
    locked: batches
      .filter(isUsed)
      .map((b) => ({
        id: b.id,
        name: b.ingredients?.name ?? "",
        unit: b.ingredients?.unit ?? "",
        qty: b.qty_in,
        total_price: b.total_price,
        unit_cost: b.unit_cost,
      })),
  };
  return <PurchaseForm ingredients={(data ?? []) as Ingredient[]} defaultTime={initial.bought_at} initial={initial} />;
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
  const edit = Boolean(param(sp, "edit"));
  return (
    <Drawer title={edit ? "Sửa phiên đi chợ" : "Phiên đi chợ"} closeHref="/purchases">
      <Suspense key={`${id}-${edit}`} fallback={<Skeleton rows={5} />}>
        {edit ? <EditPurchase id={id} /> : <PurchaseDetail id={id} />}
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
