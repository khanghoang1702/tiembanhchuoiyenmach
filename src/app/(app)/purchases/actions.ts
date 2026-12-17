"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fromDatetimeLocalVN, parseQty, parseVnd } from "@/lib/format";
import type { ActionState } from "@/lib/types";

const lineSchema = z.object({
  id: z.uuid().optional(),
  ingredient_id: z.uuid("Chọn nguyên liệu cho mọi dòng."),
  qty: z.number({ error: "Số lượng không hợp lệ." }).positive("Số lượng phải lớn hơn 0."),
  total_price: z.number({ error: "Tổng tiền không hợp lệ." }).int().nonnegative("Tổng tiền không được âm."),
});

const purchaseSchema = z.object({
  bought_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Chọn ngày giờ đi chợ."),
  store: z.string().trim().max(200),
  note: z.string().trim().max(500),
  lines: z.array(lineSchema),
});

type RawLine = { id?: string; ingredient_id: string; qty: string; total_price: string };

/** Đọc form phiên đi chợ (dùng chung cho tạo mới và sửa). */
function parsePurchase(formData: FormData) {
  let rawLines: RawLine[];
  try {
    rawLines = JSON.parse(String(formData.get("lines") ?? "[]"));
  } catch {
    return { error: "Dữ liệu dòng không hợp lệ." } as const;
  }
  const parsed = purchaseSchema.safeParse({
    bought_at: formData.get("bought_at"),
    store: formData.get("store") ?? "",
    note: formData.get("note") ?? "",
    lines: rawLines.map((l) => ({
      id: l.id || undefined,
      ingredient_id: l.ingredient_id,
      qty: parseQty(l.qty),
      total_price: parseVnd(l.total_price),
    })),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message } as const;
  return { data: parsed.data } as const;
}

export async function createPurchase(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const r = parsePurchase(formData);
  if ("error" in r) return { error: r.error };
  const { bought_at, store, note, lines } = r.data;
  if (lines.length === 0) return { error: "Thêm ít nhất một dòng." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_purchase", {
    p_bought_at: fromDatetimeLocalVN(bought_at),
    p_store: store,
    p_note: note,
    p_lines: lines.map(({ ingredient_id, qty, total_price }) => ({ ingredient_id, qty, total_price })),
  });
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  redirect(`/purchases?id=${data}`);
}

/** Sửa cả phiên: lines là các dòng chưa dùng sau khi sửa (lô đã dùng giữ nguyên ở database). */
export async function updatePurchase(purchaseId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const r = parsePurchase(formData);
  if ("error" in r) return { error: r.error };
  const { bought_at, store, note, lines } = r.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_purchase", {
    p_purchase: purchaseId,
    p_bought_at: fromDatetimeLocalVN(bought_at),
    p_store: store,
    p_note: note,
    p_lines: lines,
  });
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  redirect(`/purchases?id=${purchaseId}`);
}

export async function deletePurchase(purchaseId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_purchase", { p_purchase: purchaseId });
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  redirect("/purchases");
}
