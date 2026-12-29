import { NextResponse } from "next/server";
import { getPayOS, payosTimeToIso } from "@/lib/payos";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * payOS gọi vào đây khi tài khoản nhận tiền. Không cần đăng nhập: xác thực bằng chữ ký (checksum key).
 * Chỉ dùng dữ liệu đã qua verify(), không tin trường code/success ở ngoài.
 */
export async function POST(request: Request) {
  const payos = getPayOS();
  if (!payos) return NextResponse.json({ error: "payOS chưa cấu hình" }, { status: 503 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON không hợp lệ" }, { status: 400 });
  }

  let data;
  try {
    data = await payos.webhooks.verify(body as Parameters<typeof payos.webhooks.verify>[0]);
  } catch {
    return NextResponse.json({ error: "Chữ ký không hợp lệ" }, { status: 400 });
  }

  // Giao dịch không thành công: báo đã nhận để payOS không gửi lại.
  if (data.code !== "00") return NextResponse.json({ success: true, ignored: data.code });

  const admin = createAdminClient();
  const { data: result, error } = await admin.rpc("apply_bank_payment", {
    p_order_code: data.orderCode,
    p_amount: data.amount,
    p_reference: data.reference || `${data.paymentLinkId}:${data.transactionDateTime}`,
    p_paid_at: payosTimeToIso(data.transactionDateTime),
    p_raw: data,
  });
  // Lỗi DB: trả 500 để payOS thử gửi lại (đã chặn trùng nên gửi lại an toàn).
  if (error) {
    console.error("payOS webhook: không ghi được giao dịch", { orderCode: data.orderCode, code: error.code, message: error.message });
    return NextResponse.json({ error: "Không ghi được" }, { status: 500 });
  }
  return NextResponse.json({ success: true, result });
}
