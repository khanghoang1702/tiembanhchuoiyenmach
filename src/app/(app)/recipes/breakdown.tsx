import { formatNum1, formatQty, formatVnd } from "@/lib/format";
import type { RecipeLine } from "@/lib/types";

export function totals(lines: RecipeLine[]) {
  const sum = (k: "cost" | "kcal" | "fat") => lines.reduce((s, l) => s + (l[k] === null ? 0 : Number(l[k])), 0);
  return {
    cost: sum("cost"),
    kcal: sum("kcal"),
    fat: sum("fat"),
    missingCost: lines.filter((l) => l.cost === null).map((l) => l.name),
  };
}

/** Bảng định mức + giá vốn cho 1 ổ. `depreciation`: khấu hao thiết bị mỗi ổ (null = chưa đặt số ổ dự kiến). */
export function Breakdown({ lines, depreciation = 0 }: { lines: RecipeLine[]; depreciation?: number | null }) {
  const t = totals(lines);
  const dep = depreciation ?? 0;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl bg-brand-soft p-3">
          <div className="text-sm text-muted">Giá vốn / ổ</div>
          <div className="text-xl font-bold">{formatVnd(t.cost + dep)}</div>
        </div>
        <div className="rounded-2xl bg-brand-soft p-3">
          <div className="text-sm text-muted">Kcal</div>
          <div className="text-xl font-bold">{formatNum1(t.kcal)}</div>
        </div>
        <div className="rounded-2xl bg-brand-soft p-3">
          <div className="text-sm text-muted">Fat (g)</div>
          <div className="text-xl font-bold">{formatNum1(t.fat)}</div>
        </div>
      </div>
      {t.missingCost.length > 0 && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-amber-800">
          Chưa có giá (chưa nhập lô): {t.missingCost.join(", ")}. Giá vốn đang thiếu phần này.
        </p>
      )}
      <ul className="divide-y divide-line">
        {lines.map((l) => (
          <li key={l.ingredient_id} className="flex items-center justify-between py-2.5">
            <span>
              {l.name}
              <span className="text-muted"> · {formatQty(l.qty_per_loaf)} {l.unit}</span>
            </span>
            <span className="font-semibold">{l.cost === null ? "—" : formatVnd(l.cost)}</span>
          </li>
        ))}
        {dep > 0 && (
          <li className="flex items-center justify-between py-2.5">
            <span>Khấu hao thiết bị</span>
            <span className="font-semibold">{formatVnd(dep)}</span>
          </li>
        )}
      </ul>
      {depreciation === null && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-amber-800">
          Chưa đặt số ổ dự kiến mỗi tháng ở trang Thiết bị nên chưa cộng khấu hao; chưa chốt đơn được.
        </p>
      )}
      <p className="text-sm text-muted">Giá vốn tính theo hàng đang có trong kho; đơn bán sẽ chốt giá thật lúc bán.</p>
    </div>
  );
}
