export type OrderRow = {
  id: string;
  code: number;
  sold_at: string;
  status: "confirmed" | "cancelled";
  customer_name: string | null;
  note: string | null;
  payment_method: "bank" | "cash";
  subtotal: number;
  ship_fee: number;
  ship_cost: number;
  ship_mode: "none" | "pack" | "manual";
  /** Đơn cũ (trước 0011): số túi tự tính. Đơn mới dùng extras. */
  bags_used: number;
  extras: { ingredient_id: string; name: string; unit: string; qty: number; cogs: number }[];
  cogs: number;
  profit: number;
  paid_amount: number;
  pay_status: "unpaid" | "paid" | "refund_needed";
  order_items: { line_kind: "single" | "combo" | "gift"; qty: number; line_total: number; cogs: number; depreciation: number; products: { name: string } | null }[];
};

export const ORDER_SELECT =
  "id, code, sold_at, status, customer_name, note, payment_method, subtotal, ship_fee, ship_cost, ship_mode, bags_used, extras, cogs, profit, paid_amount, pay_status, order_items(line_kind, qty, line_total, cogs, depreciation, products(name))";

export const KIND_TEXT = { single: "lẻ", combo: "combo", gift: "tặng" } as const;

/** "Cacao ×2 · Truyền thống ×1 (combo) · Cacao ×1 (tặng)" */
export function itemsSummary(items: OrderRow["order_items"]): string {
  return items
    .map((i) => `${i.products?.name ?? "?"} ×${i.qty}${i.line_kind === "single" ? "" : ` (${KIND_TEXT[i.line_kind]})`}`)
    .join(" · ");
}

export function statusOf(o: Pick<OrderRow, "status" | "pay_status" | "payment_method">): { text: string; tone: "muted" | "green" | "red" | "amber" } {
  if (o.status === "cancelled") return o.pay_status === "refund_needed" ? { text: "Hủy, cần hoàn tiền", tone: "red" } : { text: "Đã hủy", tone: "muted" };
  if (o.pay_status === "paid") return { text: "Đã thu", tone: "green" };
  return { text: "Chờ chuyển khoản", tone: "amber" };
}

/** Khoảng [đầu ngày, đầu ngày sau) theo giờ VN cho cột timestamptz. */
export function vnDayRange(day: string): [string, string] {
  const start = new Date(`${day}T00:00:00+07:00`);
  const end = new Date(start.getTime() + 24 * 3600 * 1000);
  return [start.toISOString(), end.toISOString()];
}
