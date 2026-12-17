"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseVnd } from "@/lib/format";
import type { ActionState } from "@/lib/types";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const schema = z
  .object({
    name: z.string().trim().min(1, "Nhập tên thiết bị."),
    bought_at: z.string().regex(DATE, "Chọn ngày mua."),
    price: z.number({ error: "Nhập giá mua." }).int().positive("Giá mua phải lớn hơn 0."),
    life_months: z.number({ error: "Nhập số tháng dùng." }).int("Số tháng là số nguyên.").positive("Số tháng phải lớn hơn 0."),
    disposed_at: z.string().regex(DATE).nullable(),
    note: z.string().trim().nullable(),
  })
  .refine((v) => !v.disposed_at || v.disposed_at >= v.bought_at, { message: "Ngày thanh lý không được trước ngày mua." });

function read(formData: FormData) {
  const price = parseVnd(formData.get("price"));
  const life = parseVnd(formData.get("life_months"));
  const disposed = String(formData.get("disposed_at") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  return schema.safeParse({
    name: formData.get("name"),
    bought_at: formData.get("bought_at"),
    price: Number.isNaN(price) ? undefined : price,
    life_months: Number.isNaN(life) ? undefined : life,
    disposed_at: disposed || null,
    note: note || null,
  });
}

export async function createEquipment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = read(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("equipment").insert(parsed.data);
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  redirect("/equipment");
}

export async function updateEquipment(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = read(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("equipment").update(parsed.data).eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  redirect("/equipment");
}

/** Xóa thiết bị: đơn cũ giữ khấu hao đã chụp, chỉ đơn mới không còn tính thiết bị này. */
export async function deleteEquipment(id: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const { error } = await supabase.from("equipment").delete().eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  redirect("/equipment");
}

export async function updateLoavesPerMonth(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const n = parseVnd(formData.get("loaves_per_month"));
  if (Number.isNaN(n) || n <= 0) return { error: "Nhập số ổ dự kiến mỗi tháng (lớn hơn 0)." };

  const supabase = await createClient();
  const { error } = await supabase.from("app_settings").upsert({ key: "loaves_per_month", value: n });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Đã lưu số ổ dự kiến." };
}
