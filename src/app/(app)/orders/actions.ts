"use server";

import { revalidatePath } from "next/cache";
import { cancelPaymentLinks, createPaymentLink, recheckPayments } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/types";

export async function cancelOrder(orderId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_order", { p_order: orderId });
  if (error) return { error: error.message };
  await cancelPaymentLinks(supabase, orderId);
  revalidatePath("/", "layout");
  return { ok: "Đã hủy đơn và hoàn kho." };
}

export async function markPaid(orderId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_manual_payment", { p_order: orderId });
  if (error) return { error: error.message };
  // Đã thu tay thì mã QR đang chờ không còn dùng, hủy để khách không trả trùng.
  await cancelPaymentLinks(supabase, orderId);
  revalidatePath("/", "layout");
  return { ok: "Đã ghi nhận tiền." };
}

export async function newPaymentLink(orderId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const res = await createPaymentLink(supabase, orderId);
  revalidatePath("/", "layout");
  return res.error ? { error: res.error } : { ok: "Đã tạo mã QR mới." };
}

export async function recheckPayment(orderId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  // Bên dưới dùng service role (bỏ qua RLS) nên phải chắc là admin; tài khoản chỉ xem cũng đọc được đơn.
  const { data: admin } = await supabase.rpc("is_admin");
  if (!admin) return { error: "Tài khoản này chỉ được xem, không sửa được." };
  const { data: order } = await supabase.from("orders").select("id").eq("id", orderId).maybeSingle();
  if (!order) return { error: "Không tìm thấy đơn." };
  const res = await recheckPayments(supabase, orderId);
  revalidatePath("/", "layout");
  return res;
}
