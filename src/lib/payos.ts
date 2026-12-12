import "server-only";
import { PayOS } from "@payos/node";

/** Có đủ 3 khóa payOS chưa. Khóa chỉ ở server (không có NEXT_PUBLIC_). */
export function payosConfigured(): boolean {
  return Boolean(process.env.PAYOS_CLIENT_ID && process.env.PAYOS_API_KEY && process.env.PAYOS_CHECKSUM_KEY);
}

let client: PayOS | null = null;
export function getPayOS(): PayOS | null {
  if (!payosConfigured()) return null;
  // PAYOS_BASE_URL (tùy chọn) để trỏ sang server giả khi chạy test.
  client ??= new PayOS({ logLevel: "warn" });
  return client;
}

/** URL công khai của app, dùng cho returnUrl/cancelUrl và địa chỉ webhook. */
export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

export const WEBHOOK_PATH = "/api/webhooks/payos";

/** "2023-02-04 18:25:00" (giờ VN theo payOS) -> ISO. */
export function payosTimeToIso(s: string | null | undefined): string | null {
  if (!s) return null;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(:\d{2})?)/.exec(s);
  return m ? `${m[1]}T${m[2]}${m[3] ? "" : ":00"}+07:00` : null;
}

export function errorText(e: unknown): string {
  if (e && typeof e === "object") {
    const x = e as { desc?: string; message?: string };
    return x.desc || x.message || "Lỗi không rõ";
  }
  return String(e);
}
