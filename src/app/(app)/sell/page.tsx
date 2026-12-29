import { Suspense } from "react";
import { ErrorBox, PageHeader, Skeleton } from "@/components/ui";
import { todayVN } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { depreciationPerLoaf } from "@/lib/depreciation";
import type { Product, RecipeLine, RecipeVersion } from "@/lib/types";
import { totals } from "../recipes/breakdown";
import { SellForm, type SellConfig, type SellExtra, type SellProduct } from "./sell-form";
import { HELP } from "@/components/help";

function setting(rows: { key: string; value: unknown }[], key: string) {
  return rows.find((r) => r.key === key)?.value ?? null;
}

async function Sell() {
  const supabase = await createClient();
  const [{ data: products, error }, { data: versions }, { data: settings }, { data: packs }, { data: possible }, dep, { data: packaging }] = await Promise.all([
    supabase.from("products").select("*").order("name"),
    supabase.from("recipe_versions").select("*").order("effective_from", { ascending: false }),
    supabase.from("app_settings").select("key, value").in("key", ["combo_price"]),
    supabase.from("shipping_packs").select("*").order("bought_at"),
    supabase.rpc("loaves_possible"),
    depreciationPerLoaf(supabase),
    supabase.from("ingredients").select("id, name, unit").eq("kind", "packaging").eq("active", true).order("name"),
  ]);
  if (error) return <ErrorBox message={error.message} />;

  const today = todayVN();
  const s = (settings ?? []) as { key: string; value: unknown }[];
  const possibleMap = new Map(((possible ?? []) as { product_id: string; loaves: number | null }[]).map((p) => [p.product_id, p.loaves]));

  const sellProducts: SellProduct[] = await Promise.all(
    ((products ?? []) as Product[]).map(async (p) => {
      const current = ((versions ?? []) as RecipeVersion[]).find((v) => v.product_id === p.id && v.effective_from <= today);
      let cost: number | null = null;
      if (current) {
        const { data } = await supabase.rpc("recipe_breakdown", { p_version: current.id });
        const t = totals((data ?? []) as RecipeLine[]);
        // Giá vốn ổ = nguyên liệu + hộp + khấu hao thiết bị (như confirm_order).
        cost = t.missingCost.length || dep === null ? null : t.cost + dep;
      }
      const n = possibleMap.get(p.id);
      return { id: p.id, name: p.name, retail_price: Number(p.retail_price), cost, possible: n == null ? null : Number(n) };
    }),
  );

  // Đồ kèm = bao bì đang dùng mà không nằm trong công thức hiện hành (hộp đã trừ theo từng ổ).
  const currentIds = ((products ?? []) as Product[])
    .map((p) => ((versions ?? []) as RecipeVersion[]).find((v) => v.product_id === p.id && v.effective_from <= today)?.id)
    .filter((id): id is string => Boolean(id));
  const { data: used, error: usedError } = await supabase.from("recipe_items").select("ingredient_id").in("version_id", currentIds);
  if (usedError) return <ErrorBox message={usedError.message} />;
  const inRecipe = new Set((used ?? []).map((u) => u.ingredient_id as string));
  const extras: SellExtra[] = await Promise.all(
    ((packaging ?? []) as { id: string; name: string; unit: string }[])
      .filter((i) => !inRecipe.has(i.id))
      .map(async (i) => {
        const { data } = await supabase.rpc("fifo_cost_preview", { p_ingredient: i.id, p_qty: 1 });
        return { ...i, cost: data == null ? null : Number(data) };
      }),
  );
  const pack = ((packs ?? []) as { price: number; trips_total: number; trips_used: number }[]).find((p) => p.trips_used < p.trips_total);

  const config: SellConfig = {
    comboPrice: Number(setting(s, "combo_price") ?? 0),
    extras,
    depPerLoaf: dep,
    pack: pack ? { costPerTrip: Math.round(Number(pack.price) / pack.trips_total), tripsLeft: pack.trips_total - pack.trips_used } : null,
  };

  return <SellForm products={sellProducts} config={config} />;
}

export default function SellPage() {
  return (
    <section>
      <PageHeader title="Bán" subtitle="Chọn số ổ, ship, cách trả tiền rồi chốt đơn." help={HELP.sell} />
      <Suspense fallback={<Skeleton rows={6} />}>
        <Sell />
      </Suspense>
    </section>
  );
}
