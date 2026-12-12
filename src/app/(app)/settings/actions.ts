"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseVnd } from "@/lib/format";
import { appUrl, errorText, getPayOS, WEBHOOK_PATH } from "@/lib/payos";
import type { ActionState } from "@/lib/types";

export async function saveBagSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const bagId = String(formData.get("bag_ingredient_id") ?? "");
  const max = Number(formData.get("bag_max_loaves"));
  if (bagId && !z.uuid().safeParse(bagId).success) return { error: "Túi không hợp lệ." };
  if (!Number.isInteger(max) || max < 1) return { error: "Số ổ mỗi túi phải là số nguyên từ 1." };

  const supabase = await createClient();
  const { error } = await supabase.from("app_settings").upsert([
    { key: "bag_ingredient_id", value: bagId || null },
    { key: "bag_max_loaves", value: max },
  ]);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Đã lưu." };
}

export async function addShippingPack(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const price = parseVnd(formData.get("price"));
  const trips = Number(formData.get("trips_total"));
  const day = String(formData.get("bought_at") ?? "");
  if (Number.isNaN(price) || price < 0) return { error: "Nhập giá gói." };
  if (!Number.isInteger(trips) || trips < 1) return { error: "Số chuyến phải là số nguyên từ 1." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "Chọn ngày mua." };

  const supabase = await createClient();
  const { error } = await supabase.from("shipping_packs").insert({ price, trips_total: trips, bought_at: `${day}T12:00:00+07:00` });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Đã thêm gói." };
}

export async function deleteShippingPack(id: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("shipping_packs").delete().eq("id", id).eq("trips_used", 0).select("id");
  if (error) return { error: error.message.includes("foreign key") ? "Gói đã có đơn dùng, không xóa được." : error.message };
  if (!data?.length) return { error: "Gói đã dùng chuyến, không xóa được." };
  revalidatePath("/", "layout");
  return undefined;
}

export async function savePayosMinutes(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const hours = Number(String(formData.get("hours") ?? "").replace(",", "."));
  if (!Number.isFinite(hours) || hours < 0.1 || hours > 24 * 30) return { error: "Thời hạn từ 0,1 đến 720 giờ." };
  const supabase = await createClient();
  const { error } = await supabase.from("app_settings").upsert({ key: "payos_link_minutes", value: Math.round(hours * 60) });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Đã lưu. Áp dụng cho mã tạo từ giờ." };
}

/** Báo payOS gửi webhook về app. payOS sẽ gọi thử địa chỉ này, nên app phải đang chạy ở URL công khai. */
export async function registerPayosWebhook(_prev: ActionState, _formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const { data: ok } = await supabase.rpc("is_admin");
  if (!ok) return { error: "Không có quyền." };
  const payos = getPayOS();
  if (!payos) return { error: "Chưa cấu hình khóa payOS." };
  const url = `${appUrl()}${WEBHOOK_PATH}`;
  if (/localhost|127\.0\.0\.1/.test(url)) return { error: `payOS không gọi được ${url}. Đặt NEXT_PUBLIC_APP_URL là địa chỉ công khai (sau khi deploy).` };
  try {
    await payos.webhooks.confirm(url);
    return { ok: `Đã đăng ký webhook: ${url}` };
  } catch (e) {
    return { error: errorText(e) };
  }
}
