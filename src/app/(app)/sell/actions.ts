"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createPaymentLink } from "@/lib/payments";
import { payosConfigured } from "@/lib/payos";
import { createClient } from "@/lib/supabase/server";
import { fromDatetimeLocalVN } from "@/lib/format";
import type { ActionState } from "@/lib/types";

const qtyLine = z.object({ product_id: z.uuid(), qty: z.number().int().min(0) });

const orderSchema = z.object({
  payment_method: z.enum(["bank", "cash"], { error: "Chọn chuyển khoản hoặc tiền mặt." }),
  singles: z.array(qtyLine),
  gifts: z.array(qtyLine),
  combos: z.number().int().min(0),
  extras: z.array(z.object({ ingredient_id: z.uuid(), qty: z.number().int().min(0) })),
  ship_mode: z.enum(["none", "pack", "manual"]),
  ship_fee: z.number().int().min(0, "Phí ship không được âm."),
  ship_cost: z.number().int().min(0, "Chi phí ship không được âm."),
  customer_name: z.string().trim().max(60, "Tên khách tối đa 60 ký tự."),
  note: z.string().trim().max(500),
  sold_at: z.string().regex(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})?$/),
});

export async function confirmOrder(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("order") ?? "{}"));
  } catch {
    return { error: "Dữ liệu đơn không hợp lệ." };
  }
  const parsed = orderSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const o = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("confirm_order", {
    p: { ...o, sold_at: o.sold_at ? fromDatetimeLocalVN(o.sold_at) : null },
  });
  if (error) return { error: error.message };

  // Chuyển khoản: tạo mã QR payOS ngay để hiện trong đơn. Lỗi thì đơn vẫn giữ, có nút tạo lại trong đơn.
  if (o.payment_method === "bank" && payosConfigured()) await createPaymentLink(supabase, data as string);

  revalidatePath("/", "layout");
  redirect(`/orders?id=${data}`);
}
