"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fromDatetimeLocalVN, parseQty, parseVnd } from "@/lib/format";
import type { ActionState } from "@/lib/types";

const lineSchema = z.object({
  ingredient_id: z.uuid("Chọn nguyên liệu cho mọi dòng."),
  qty: z.number({ error: "Số lượng không hợp lệ." }).positive("Số lượng phải lớn hơn 0."),
  total_price: z.number({ error: "Tổng tiền không hợp lệ." }).int().nonnegative("Tổng tiền không được âm."),
});

const purchaseSchema = z.object({
  bought_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Chọn ngày giờ đi chợ."),
  store: z.string().trim().max(200),
  note: z.string().trim().max(500),
  lines: z.array(lineSchema).min(1, "Thêm ít nhất một dòng."),
});

export async function createPurchase(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let rawLines: { ingredient_id: string; qty: string; total_price: string }[];
  try {
    rawLines = JSON.parse(String(formData.get("lines") ?? "[]"));
  } catch {
    return { error: "Dữ liệu dòng không hợp lệ." };
  }

  const parsed = purchaseSchema.safeParse({
    bought_at: formData.get("bought_at"),
    store: formData.get("store") ?? "",
    note: formData.get("note") ?? "",
    lines: rawLines.map((l) => ({
      ingredient_id: l.ingredient_id,
      qty: parseQty(l.qty),
      total_price: parseVnd(l.total_price),
    })),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const { bought_at, store, note, lines } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_purchase", {
    p_bought_at: fromDatetimeLocalVN(bought_at),
    p_store: store,
    p_note: note,
    p_lines: lines,
  });
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  redirect(`/purchases?id=${data}`);
}

const batchSchema = z.object({
  qty: z.number({ error: "Số lượng không hợp lệ." }).positive("Số lượng phải lớn hơn 0."),
  total_price: z.number({ error: "Tổng tiền không hợp lệ." }).int().nonnegative(),
});

export async function updateBatch(batchId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = batchSchema.safeParse({
    qty: parseQty(formData.get("qty")),
    total_price: parseVnd(formData.get("total_price")),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_batch", {
    p_batch: batchId,
    p_qty: parsed.data.qty,
    p_total_price: parsed.data.total_price,
  });
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  return { ok: "Đã lưu." };
}

export async function deleteBatch(batchId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_batch", { p_batch: batchId });
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  // Phiên hết lô thì đã bị xóa: về danh sách.
  if (!data) redirect("/purchases");
  return undefined;
}
