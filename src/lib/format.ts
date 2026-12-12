const TZ = "Asia/Ho_Chi_Minh";

const vnd = new Intl.NumberFormat("vi-VN");
const qtyFmt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 });
const oneDec = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

/** 45000 -> "45.000đ". Số lẻ (đơn giá lô) làm tròn tới đồng. */
export function formatVnd(n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === "") return "—";
  return `${vnd.format(Math.round(Number(n)))}đ`;
}

/** Đơn giá nhỏ (đ/g) giữ 1 số lẻ: 12,5đ. */
export function formatUnitCost(n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === "") return "—";
  const v = Number(n);
  return `${v < 100 ? oneDec.format(v) : vnd.format(Math.round(v))}đ`;
}

export function formatQty(n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === "") return "—";
  return qtyFmt.format(Number(n));
}

export function formatNum1(n: number | string | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return oneDec.format(Number(n));
}

/** "45.000" / "45,000" / "45000" -> 45000. Trả NaN nếu rỗng. */
export function parseVnd(s: FormDataEntryValue | null): number {
  const digits = String(s ?? "").replace(/[^\d]/g, "");
  return digits ? Number(digits) : NaN;
}

/** "1,5" hoặc "1.5" -> 1.5. Trả NaN nếu không hợp lệ. */
export function parseQty(s: FormDataEntryValue | null): number {
  const t = String(s ?? "").trim().replace(",", ".");
  return t === "" ? NaN : Number(t);
}

function parts(d: Date) {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)!.value;
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), mi: get("minute") };
}

/** Ngày hôm nay ở VN, dạng YYYY-MM-DD. */
export function todayVN(now = new Date()): string {
  const { y, m, d } = parts(now);
  return `${y}-${m}-${d}`;
}

/** Giá trị cho <input type="datetime-local"> theo giờ VN. */
export function datetimeLocalVN(d = new Date()): string {
  const p = parts(d);
  return `${p.y}-${p.m}-${p.d}T${p.h}:${p.mi}`;
}

/** "2026-12-12T09:30" (giờ VN) -> ISO có múi giờ. */
export function fromDatetimeLocalVN(s: string): string {
  return `${s}:00+07:00`;
}

export function formatDateVN(iso: string): string {
  const { y, m, d } = parts(new Date(iso));
  return `${d}/${m}/${y}`;
}

export function formatDateTimeVN(iso: string): string {
  const { y, m, d, h, mi } = parts(new Date(iso));
  return `${d}/${m}/${y} ${h}:${mi}`;
}

/** "2026-12-09" (cột date) -> "09/12/2026". */
export function formatPlainDate(s: string): string {
  const [y, m, d] = s.split("-");
  return `${d}/${m}/${y}`;
}
