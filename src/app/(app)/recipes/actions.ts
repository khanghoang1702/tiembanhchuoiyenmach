"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseQty, parseVnd } from "@/lib/format";
import type { ActionState } from "@/lib/types";

const versionSchema = z.object({
  product_id: z.uuid(),
  effective_from: z.iso.date("Chọn ngày hiệu lực."),
  note: z.string().trim().max(500),
  items: z
    .array(
      z.object({
        ingredient_id: z.uuid("Chọn nguyên liệu cho mọi dòng."),
        qty_per_loaf: z.number({ error: "Định mức không hợp lệ." }).positive("Định mức phải lớn hơn 0."),
      }),
    )
    .min(1, "Công thức cần ít nhất một nguyên liệu."),
});

export async function saveRecipeVersion(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let rawItems: { ingredient_id: string; qty: string }[];
  try {
    rawItems = JSON.parse(String(formData.get("items") ?? "[]"));
  } catch {
    return { error: "Dữ liệu dòng không hợp lệ." };
  }

  const parsed = versionSchema.safeParse({
    product_id: formData.get("product_id"),
    effective_from: formData.get("effective_from"),
    note: formData.get("note") ?? "",
    items: rawItems.map((i) => ({ ingredient_id: i.ingredient_id, qty_per_loaf: parseQty(i.qty) })),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const { product_id, effective_from, note, items } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_recipe_version", {
    p_product: product_id,
    p_effective_from: effective_from,
    p_note: note,
    p_items: items,
  });
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  redirect(`/recipes?id=${data}`);
}

export async function deleteRecipeVersion(versionId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_recipe_version", { p_version: versionId });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  redirect("/recipes");
}

export async function updateRetailPrice(productId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const price = parseVnd(formData.get("retail_price"));
  if (Number.isNaN(price)) return { error: "Nhập giá bán." };

  const supabase = await createClient();
  const { error } = await supabase.from("products").update({ retail_price: price }).eq("id", productId);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Đã lưu giá bán." };
}

export async function updateComboPrice(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const price = parseVnd(formData.get("combo_price"));
  if (Number.isNaN(price)) return { error: "Nhập giá combo." };

  const supabase = await createClient();
  const { error } = await supabase.from("app_settings").upsert({ key: "combo_price", value: price });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Đã lưu giá combo." };
}
