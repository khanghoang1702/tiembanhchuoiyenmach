import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { appUrl, errorText, getPayOS, payosTimeToIso } from "@/lib/payos";

type Started = { link_id: string; order_code: number; amount: number; description: string; expires_at: string; replaced: number[] };

/** Hủy mã trên payOS, bỏ qua lỗi (mã có thể đã hết hạn hoặc đã hủy). */
async function cancelOnPayOS(codes: number[], reason: string) {
  const payos = getPayOS();
  if (!payos) return;
  await Promise.allSettled(codes.map((c) => payos.paymentRequests.cancel(Number(c), reason)));
}

/**
 * Tạo mã QR payOS cho phần còn nợ của đơn. Mã đang chờ (nếu có) bị thay và hủy trên payOS.
 * `supabase` là client của admin đang đăng nhập (RLS kiểm quyền).
 */
export async function createPaymentLink(supabase: SupabaseClient, orderId: string): Promise<{ error?: string }> {
  const payos = getPayOS();
  if (!payos) return { error: "Chưa cấu hình payOS (PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY)." };

  const { data, error } = await supabase.rpc("start_payment_link", { p_order: orderId }).single<Started>();
  if (error || !data) return { error: error?.message ?? "Không tạo được mã." };
  if (data.replaced.length) await cancelOnPayOS(data.replaced, "Tạo mã mới");

  const back = `${appUrl()}/thanks`;
  try {
    const res = await payos.paymentRequests.create({
      orderCode: Number(data.order_code),
      amount: Number(data.amount),
      description: data.description,
      returnUrl: back,
      cancelUrl: `${back}?cancel=1`,
      expiredAt: Math.floor(new Date(data.expires_at).getTime() / 1000),
    });
    const { error: saveErr } = await supabase.rpc("save_payment_link", { p_link: data.link_id, p: res });
    if (saveErr) return { error: saveErr.message };
    return {};
  } catch (e) {
    const msg = `payOS: ${errorText(e)}`;
    await supabase.rpc("save_payment_link", { p_link: data.link_id, p: { error: msg } });
    return { error: msg };
  }
}

/** Hủy mã đang chờ của đơn (khi hủy đơn). */
export async function cancelPaymentLinks(supabase: SupabaseClient, orderId: string) {
  const { data } = await supabase.rpc("cancel_pending_links", { p_order: orderId });
  if (Array.isArray(data) && data.length) await cancelOnPayOS(data as number[], "Hủy đơn");
}

/**
 * "Kiểm tra lại": hỏi payOS từng mã của đơn, ghi các giao dịch chưa có (khi lỡ webhook).
 * Gọi sau khi đã chắc người dùng là admin (đọc được đơn qua RLS).
 */
export async function recheckPayments(supabase: SupabaseClient, orderId: string): Promise<{ error?: string; ok?: string }> {
  const payos = getPayOS();
  if (!payos) return { error: "Chưa cấu hình payOS." };
  const { data: links, error } = await supabase
    .from("payment_links")
    .select("id, order_code, status")
    .eq("order_id", orderId)
    .not("payment_link_id", "is", null);
  if (error) return { error: error.message };
  if (!links?.length) return { error: "Đơn chưa có mã QR nào." };

  let admin;
  try {
    admin = createAdminClient();
  } catch (e) {
    return { error: errorText(e) };
  }
  let added = 0;
  for (const l of links) {
    let info;
    try {
      info = await payos.paymentRequests.get(Number(l.order_code));
    } catch (e) {
      return { error: `payOS: ${errorText(e)}` };
    }
    for (const t of info.transactions ?? []) {
      const { data: r, error: e } = await admin.rpc("apply_bank_payment", {
        p_order_code: Number(l.order_code),
        p_amount: t.amount,
        p_reference: t.reference,
        p_paid_at: payosTimeToIso(t.transactionDateTime),
        p_raw: { source: "recheck", ...t },
      });
      if (e) return { error: e.message };
      if (r !== "duplicate") added++;
    }
    if ((info.status === "EXPIRED" || info.status === "CANCELLED") && l.status === "PENDING") {
      await supabase.from("payment_links").update({ status: info.status }).eq("id", l.id);
    }
  }
  return { ok: added ? `Đã ghi thêm ${added} giao dịch.` : "payOS chưa ghi nhận giao dịch mới." };
}
