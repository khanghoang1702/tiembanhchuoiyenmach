"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseQty } from "@/lib/format";
import type { ActionState } from "@/lib/types";

const optionalNum = z.number().nonnegative().nullable();

const schema = z.object({
  name: z.string().trim().min(1, "Nhập tên."),
  unit: z.string().trim().min(1, "Nhập đơn vị."),
  kind: z.enum(["ingredient", "packaging"]),
  kcal_per_100g: optionalNum,
  fat_per_100g: optionalNum,
  low_stock_at: optionalNum,
});

function numOrNull(v: FormDataEntryValue | null) {
  const n = parseQty(v);
  return Number.isNaN(n) ? null : n;
}

function read(formData: FormData) {
  return schema.safeParse({
    name: formData.get("name"),
    unit: formData.get("unit"),
    kind: formData.get("kind"),
    kcal_per_100g: numOrNull(formData.get("kcal_per_100g")),
    fat_per_100g: numOrNull(formData.get("fat_per_100g")),
    low_stock_at: numOrNull(formData.get("low_stock_at")),
  });
}

function dbError(message: string) {
  if (message.includes("ingredients_name_key")) return "Tên này đã có.";
  return message;
}

export async function createIngredient(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = read(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("ingredients").insert(parsed.data);
  if (error) return { error: dbError(error.message) };

  revalidatePath("/", "layout");
  redirect("/ingredients");
}

export async function updateIngredient(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = read(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase
    .from("ingredients")
    .update({ ...parsed.data, active: formData.get("active") === "on" })
    .eq("id", id);
  if (error) return { error: dbError(error.message) };

  revalidatePath("/", "layout");
  redirect("/ingredients");
}
