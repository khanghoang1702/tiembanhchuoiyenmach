import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { Drawer } from "@/components/drawer";
import { RowLink } from "@/components/row-link";
import {
  Badge, Empty, ErrorBox, LinkButton, NUM, PageHeader, Skeleton, TABLE, TABLE_WRAP, TD, TH, param,
} from "@/components/ui";
import { formatDateVN, formatNum1, formatQty, formatUnitCost, formatVnd } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { KIND_LABEL, type Batch, type Ingredient, type IngredientStock } from "@/lib/types";
import { createIngredient, updateIngredient } from "./actions";
import { IngredientFields } from "./fields";
import { HELP } from "@/components/help";

type SP = Promise<Record<string, string | string[] | undefined>>;

async function IngredientTable({ searchParams }: { searchParams: SP }) {
  const selected = param(await searchParams, "id");
  const supabase = await createClient();
  const [{ data, error }, { data: detail }] = await Promise.all([
    supabase.from("ingredient_stock").select("*").order("kind").order("name"),
    supabase.from("ingredients").select("id, kcal_per_100g, fat_per_100g"),
  ]);
  if (error) return <ErrorBox message={error.message} />;
  const rows = (data ?? []) as IngredientStock[];
  if (rows.length === 0) return <Empty>Chưa có nguyên liệu. Bấm “+ Thêm nguyên liệu”.</Empty>;
  const nutri = new Map((detail ?? []).map((d) => [d.id as string, d]));

  return (
    <div className={TABLE_WRAP}>
      <table className={TABLE}>
        <thead>
          <tr>
            <th className={TH}>Tên</th>
            <th className={TH}>Loại</th>
            <th className={`${TH} ${NUM}`}>Tồn</th>
            <th className={`${TH} ${NUM}`}>Đơn giá lô</th>
            <th className={`${TH} ${NUM}`}>Kcal/100g</th>
            <th className={`${TH} ${NUM}`}>Fat/100g</th>
            <th className={TH}>Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const low = r.low_stock_at !== null && Number(r.qty_on_hand) < Number(r.low_stock_at);
            const cost = r.current_unit_cost ?? r.last_unit_cost;
            const n = nutri.get(r.id);
            return (
              <RowLink key={r.id} href={`/ingredients?id=${r.id}`} active={r.id === selected}>
                <td className={`${TD} font-semibold`}>{r.name}</td>
                <td className={`${TD} text-muted`}>{KIND_LABEL[r.kind]}</td>
                <td className={`${TD} ${NUM} ${low ? "font-bold text-red-600" : ""}`}>{formatQty(r.qty_on_hand)} {r.unit}</td>
                <td className={`${TD} ${NUM}`}>{cost === null ? "—" : `${formatUnitCost(cost)}/${r.unit}`}</td>
                <td className={`${TD} ${NUM}`}>{n?.kcal_per_100g == null ? "—" : formatNum1(n.kcal_per_100g)}</td>
                <td className={`${TD} ${NUM}`}>{n?.fat_per_100g == null ? "—" : formatNum1(n.fat_per_100g)}</td>
                <td className={TD}>
                  {!r.active ? <Badge>Ngừng dùng</Badge> : low ? <Badge tone="red">Sắp hết</Badge> : cost === null ? <Badge tone="amber">Chưa nhập lô</Badge> : <Badge tone="green">Đủ</Badge>}
                </td>
              </RowLink>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

async function EditIngredient({ id }: { id: string }) {
  const supabase = await createClient();
  const [{ data: ing }, { data: batches }] = await Promise.all([
    supabase.from("ingredients").select("*").eq("id", id).maybeSingle(),
    supabase.from("stock_batches").select("*").eq("ingredient_id", id).order("received_at", { ascending: false }).limit(30),
  ]);
  if (!ing) notFound();
  const ingredient = ing as Ingredient;

  return (
    <>
      <ActionForm action={updateIngredient.bind(null, id)} submitLabel="Lưu">
        <IngredientFields value={ingredient} />
        <label className="flex min-h-12 items-center gap-3">
          <input type="checkbox" name="active" defaultChecked={ingredient.active} className="h-6 w-6 accent-brand" />
          Đang dùng
        </label>
      </ActionForm>

      <h3 className="mb-2 mt-8 text-lg font-semibold">Các lô gần đây</h3>
      {(batches ?? []).length === 0 ? (
        <p className="text-muted">Chưa có lô nào.</p>
      ) : (
        <div className={TABLE_WRAP}>
          <table className={TABLE}>
            <thead>
              <tr>
                <th className={TH}>Ngày</th>
                <th className={`${TH} ${NUM}`}>Nhập</th>
                <th className={`${TH} ${NUM}`}>Đơn giá</th>
                <th className={`${TH} ${NUM}`}>Còn</th>
              </tr>
            </thead>
            <tbody>
              {((batches ?? []) as Batch[]).map((b) => (
                <RowLink key={b.id} href={`/purchases?id=${b.purchase_id}`}>
                  <td className={TD}>{formatDateVN(b.received_at)}</td>
                  <td className={`${TD} ${NUM}`}>{formatQty(b.qty_in)} · {formatVnd(b.total_price)}</td>
                  <td className={`${TD} ${NUM}`}>{formatUnitCost(b.unit_cost)}</td>
                  <td className={`${TD} ${NUM}`}>{formatQty(b.qty_left)}</td>
                </RowLink>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-sm text-muted">Bấm một lô để mở lần đi chợ của lô đó. <Link href="/purchases" className="text-brand">Tất cả lần đi chợ</Link></p>
    </>
  );
}

async function IngredientDrawer({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const id = param(sp, "id");
  if (param(sp, "new")) {
    return (
      <Drawer title="Thêm nguyên liệu" closeHref="/ingredients">
        <ActionForm action={createIngredient} submitLabel="Thêm">
          <IngredientFields />
        </ActionForm>
      </Drawer>
    );
  }
  if (!id) return null;
  return (
    <Drawer title="Sửa nguyên liệu" closeHref="/ingredients">
      <Suspense key={id} fallback={<Skeleton rows={6} />}>
        <EditIngredient id={id} />
      </Suspense>
    </Drawer>
  );
}

export default function IngredientsPage({ searchParams }: PageProps<"/ingredients">) {
  return (
    <section>
      <PageHeader
        title="Nguyên liệu"
        subtitle="Nguyên liệu và bao bì. Bấm một dòng để sửa."
        help={HELP.ingredients}
        action={<LinkButton href="/ingredients?new=1">+ Thêm nguyên liệu</LinkButton>}
      />
      <Suspense fallback={<Skeleton rows={6} />}>
        <IngredientTable searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <IngredientDrawer searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
