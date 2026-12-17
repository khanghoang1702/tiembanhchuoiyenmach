import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { Drawer } from "@/components/drawer";
import { RowLink } from "@/components/row-link";
import {
  BTN_DANGER, BTN_GHOST, Badge, CARD, ErrorBox, INPUT, NUM, PageHeader, Skeleton, TABLE, TABLE_WRAP, TD, TH, param,
} from "@/components/ui";
import { formatPlainDate, formatVnd, todayVN } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { depreciationPerLoaf } from "@/lib/depreciation";
import type { Ingredient, Product, RecipeLine, RecipeVersion } from "@/lib/types";
import { deleteRecipeVersion, updateComboPrice, updateRetailPrice } from "./actions";
import { Breakdown, totals } from "./breakdown";
import { RecipeForm } from "./recipe-form";
import { HELP } from "@/components/help";

type SP = Promise<Record<string, string | string[] | undefined>>;
type Loaded = { product: Product; versions: RecipeVersion[]; current?: RecipeVersion; cost: number | null; kcal: number };

function Profit({ label, price, cost }: { label: string; price: number; cost: number | null }) {
  if (cost === null || price <= 0) return null;
  const profit = price - cost;
  return (
    <p className="flex justify-between rounded-xl bg-green-50 px-3 py-2">
      <span>{label}</span>
      <b className={profit < 0 ? "text-red-600" : "text-green-800"}>{formatVnd(profit)}</b>
    </p>
  );
}

function ProductCard({ l }: { l: Loaded }) {
  const newHref = `/recipes?new=${l.product.id}${l.current ? `&from=${l.current.id}` : ""}`;
  return (
    <div className={`${CARD} flex flex-col gap-3`}>
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold">{l.product.name}</h2>
        {l.current ? <Badge tone="green">Từ {formatPlainDate(l.current.effective_from)}</Badge> : <Badge tone="amber">Chưa có công thức</Badge>}
      </div>
      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-xl bg-brand-soft p-2">
          <div className="text-sm text-muted">Giá vốn / ổ</div>
          <div className="text-lg font-bold">{l.cost === null ? "—" : formatVnd(l.cost)}</div>
        </div>
        <div className="rounded-xl bg-brand-soft p-2">
          <div className="text-sm text-muted">Kcal / ổ</div>
          <div className="text-lg font-bold">{l.current ? Math.round(l.kcal) : "—"}</div>
        </div>
      </div>
      <ActionForm action={updateRetailPrice.bind(null, l.product.id)} submitLabel="Lưu" buttonClass={BTN_GHOST} className="grid grid-cols-[1fr_auto] items-end gap-2">
        <label className="flex flex-col gap-1 text-sm font-medium text-muted">
          Giá bán lẻ (đ)
          <input name="retail_price" inputMode="numeric" defaultValue={Number(l.product.retail_price)} className={INPUT} />
        </label>
      </ActionForm>
      <Profit label="Lãi ước tính 1 ổ lẻ" price={Number(l.product.retail_price)} cost={l.cost} />
      <Link href={newHref} scroll={false} className={BTN_GHOST}>+ Phiên bản mới</Link>
    </div>
  );
}

function ComboCard({ price, items }: { price: number; items: Loaded[] }) {
  const ready = items.length === 2 && items.every((i) => i.cost !== null);
  const cost = ready ? items.reduce((s, i) => s + (i.cost ?? 0), 0) : null;
  return (
    <div className={`${CARD} flex flex-col gap-3`}>
      <div>
        <h2 className="text-xl font-bold">Combo</h2>
        <p className="text-sm text-muted">1 {items.map((i) => i.product.name).join(" + 1 ")}. Chia đều 2 ổ, 2 hộp, 1 túi.</p>
      </div>
      <ActionForm action={updateComboPrice} submitLabel="Lưu" buttonClass={BTN_GHOST} className="grid grid-cols-[1fr_auto] items-end gap-2">
        <label className="flex flex-col gap-1 text-sm font-medium text-muted">
          Giá combo (đ)
          <input name="combo_price" inputMode="numeric" defaultValue={price} className={INPUT} />
        </label>
      </ActionForm>
      {price > 0 && <p className="text-sm text-muted">Mỗi ổ trong combo tính {formatVnd(price / 2)}.</p>}
      {cost !== null && (
        <p className="flex justify-between text-sm text-muted">
          <span>Giá vốn 2 ổ</span>
          <span>{formatVnd(cost)}</span>
        </p>
      )}
      <Profit label="Lãi ước tính 1 combo" price={price} cost={cost} />
    </div>
  );
}

async function Recipes({ searchParams }: { searchParams: SP }) {
  const selected = param(await searchParams, "id");
  const supabase = await createClient();
  const [{ data: products, error }, { data: versions }, { data: combo }, dep] = await Promise.all([
    supabase.from("products").select("*").order("name"),
    supabase.from("recipe_versions").select("*").order("effective_from", { ascending: false }),
    supabase.from("app_settings").select("value").eq("key", "combo_price").maybeSingle(),
    depreciationPerLoaf(supabase),
  ]);
  if (error) return <ErrorBox message={error.message} />;
  const today = todayVN();
  const allVersions = (versions ?? []) as RecipeVersion[];

  const loaded: Loaded[] = await Promise.all(
    ((products ?? []) as Product[]).map(async (product) => {
      const own = allVersions.filter((v) => v.product_id === product.id);
      const current = own.find((v) => v.effective_from <= today);
      if (!current) return { product, versions: own, cost: null, kcal: 0 };
      const { data } = await supabase.rpc("recipe_breakdown", { p_version: current.id });
      const t = totals((data ?? []) as RecipeLine[]);
      return { product, versions: own, current, cost: t.missingCost.length || dep === null ? null : t.cost + dep, kcal: t.kcal };
    }),
  );
  const nameOf = new Map(loaded.map((l) => [l.product.id, l.product.name]));
  const currentIds = new Set(loaded.map((l) => l.current?.id));

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 md:grid-cols-3">
        {loaded.map((l) => <ProductCard key={l.product.id} l={l} />)}
        <ComboCard price={Number(combo?.value ?? 0)} items={loaded} />
      </div>
      <p className="-mt-3 text-sm text-muted">
        Giá vốn theo hàng đang có trong kho{dep ? `, gồm ${formatVnd(dep)} khấu hao thiết bị mỗi ổ` : ""}. Lãi ước tính chưa trừ túi xách và ship.
        {dep === null && <> Chưa đặt số ổ dự kiến ở trang <Link href="/equipment" className="text-brand">Thiết bị</Link> nên chưa tính được giá vốn.</>}
      </p>

      <div>
        <h2 className="mb-2 text-lg font-semibold">Các phiên bản</h2>
        <div className={TABLE_WRAP}>
          <table className={TABLE}>
            <thead>
              <tr>
                <th className={TH}>Vị</th>
                <th className={TH}>Áp dụng từ</th>
                <th className={TH}>Ghi chú</th>
                <th className={`${TH} ${NUM}`}>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {allVersions.map((v) => (
                <RowLink key={v.id} href={`/recipes?id=${v.id}`} active={v.id === selected}>
                  <td className={`${TD} font-semibold`}>{nameOf.get(v.product_id)}</td>
                  <td className={`${TD} whitespace-nowrap`}>{formatPlainDate(v.effective_from)}</td>
                  <td className={`${TD} text-muted`}>{v.note ?? "—"}</td>
                  <td className={`${TD} ${NUM}`}>
                    {currentIds.has(v.id) ? <Badge tone="green">Đang dùng</Badge> : v.effective_from > today ? <Badge tone="brand">Sắp áp dụng</Badge> : <Badge>Cũ</Badge>}
                  </td>
                </RowLink>
              ))}
              {allVersions.length === 0 && (
                <tr><td colSpan={4} className={`${TD} text-center text-muted`}>Chưa có phiên bản nào. Bấm “+ Phiên bản mới” ở thẻ từng vị.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

async function VersionDetail({ id }: { id: string }) {
  const supabase = await createClient();
  const [{ data: v }, { data: lines }, { count }, dep] = await Promise.all([
    supabase.from("recipe_versions").select("*, products(name)").eq("id", id).maybeSingle(),
    supabase.rpc("recipe_breakdown", { p_version: id }),
    supabase.from("order_items").select("id", { count: "exact", head: true }).eq("recipe_version_id", id),
    depreciationPerLoaf(supabase),
  ]);
  if (!v) notFound();
  const used = (count ?? 0) > 0;

  return (
    <div className="flex flex-col gap-4">
      <div className={CARD}>
        <div className="text-xl font-bold">{(v.products as { name: string } | null)?.name}</div>
        <div className="text-muted">Áp dụng từ {formatPlainDate(v.effective_from)}</div>
        {v.note && <div className="mt-1">{v.note}</div>}
      </div>
      <Breakdown lines={(lines ?? []) as RecipeLine[]} depreciation={dep} />
      {used ? (
        <p className="text-muted">Đã có {count} dòng đơn dùng phiên bản này nên không sửa, xóa được. Đổi công thức = tạo phiên bản từ ngày mới.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Link href={`/recipes?new=${v.product_id}&from=${v.id}&date=${v.effective_from}`} scroll={false} className={BTN_GHOST}>
            Sửa phiên bản này
          </Link>
          <ActionForm
            action={deleteRecipeVersion.bind(null, v.id)}
            submitLabel="Xóa phiên bản"
            pendingLabel="Đang xóa..."
            buttonClass={`${BTN_DANGER} w-full`}
            confirmText="Xóa phiên bản công thức này?"
          />
        </div>
      )}
      <Link href={`/recipes?new=${v.product_id}&from=${v.id}`} scroll={false} className={BTN_GHOST}>
        Tạo phiên bản mới từ bản này
      </Link>
    </div>
  );
}

async function NewVersion({ productId, fromId, date }: { productId: string; fromId: string; date: string }) {
  const supabase = await createClient();
  const [{ data: product }, { data: ingredients }, { data: items }] = await Promise.all([
    supabase.from("products").select("id, name").eq("id", productId).maybeSingle(),
    supabase.from("ingredients").select("*").eq("active", true).order("kind").order("name"),
    fromId
      ? supabase.from("recipe_items").select("ingredient_id, qty_per_loaf").eq("version_id", fromId)
      : Promise.resolve({ data: [] }),
  ]);
  if (!product) notFound();
  return (
    <>
      <p className="mb-4 text-xl font-bold">{product.name}</p>
      <RecipeForm
        productId={product.id}
        ingredients={(ingredients ?? []) as Ingredient[]}
        initialItems={(items ?? []) as { ingredient_id: string; qty_per_loaf: number }[]}
        defaultDate={date || todayVN()}
        editing={Boolean(date)}
      />
    </>
  );
}

async function RecipeDrawer({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const productId = param(sp, "new");
  if (productId) {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(param(sp, "date")) ? param(sp, "date") : "";
    return (
      <Drawer title={date ? "Sửa phiên bản" : "Phiên bản công thức mới"} closeHref="/recipes">
        <Suspense key={productId + param(sp, "from")} fallback={<Skeleton rows={5} />}>
          <NewVersion productId={productId} fromId={param(sp, "from")} date={date} />
        </Suspense>
      </Drawer>
    );
  }
  const id = param(sp, "id");
  if (!id) return null;
  return (
    <Drawer title="Phiên bản công thức" closeHref="/recipes">
      <Suspense key={id} fallback={<Skeleton rows={5} />}>
        <VersionDetail id={id} />
      </Suspense>
    </Drawer>
  );
}

export default function RecipesPage({ searchParams }: PageProps<"/recipes">) {
  return (
    <section>
      <PageHeader title="Công thức" subtitle="Mỗi vị có nhiều phiên bản theo ngày áp dụng." help={HELP.recipes} />
      <Suspense fallback={<Skeleton rows={6} />}>
        <Recipes searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <RecipeDrawer searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
