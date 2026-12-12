"use client";

import { submitNoReset } from "@/components/action-form";
import { useActionState, useState } from "react";
import { BTN, BTN_GHOST, CARD, INPUT, LABEL } from "@/components/ui";
import { formatUnitCost, formatVnd, parseQty, parseVnd } from "@/lib/format";
import type { Ingredient } from "@/lib/types";
import { createPurchase } from "./actions";

type Line = { key: number; ingredient_id: string; qty: string; total_price: string };

let nextKey = 1;
const blank = (): Line => ({ key: nextKey++, ingredient_id: "", qty: "", total_price: "" });

export function PurchaseForm({ ingredients, defaultTime }: { ingredients: Ingredient[]; defaultTime: string }) {
  const [state, action, pending] = useActionState(createPurchase, undefined);
  const [lines, setLines] = useState<Line[]>(() => [blank()]);

  const update = (key: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const total = lines.reduce((s, l) => s + (parseVnd(l.total_price) || 0), 0);
  const unitOf = (id: string) => ingredients.find((i) => i.id === id)?.unit ?? "";
  const payload = lines.map((l) => ({ ingredient_id: l.ingredient_id, qty: l.qty, total_price: l.total_price }));

  return (
    <form onSubmit={submitNoReset(action)} className="flex flex-col gap-4">
      <input type="hidden" name="lines" value={JSON.stringify(payload)} />
      <div className="grid grid-cols-2 gap-3">
        <label className={LABEL}>
          Ngày giờ đi chợ
          <input type="datetime-local" name="bought_at" required defaultValue={defaultTime} className={INPUT} />
        </label>
        <label className={LABEL}>
          Nơi mua
          <input name="store" placeholder="Chợ, Bách Hóa Xanh..." className={INPUT} />
        </label>
      </div>

      <h3 className="mt-2 font-semibold">Các dòng ({lines.length})</h3>
      {lines.map((l, idx) => {
        const qty = parseQty(l.qty);
        const price = parseVnd(l.total_price);
        const unit = unitOf(l.ingredient_id);
        return (
          <div key={l.key} className={`${CARD} flex flex-col gap-3`}>
            <div className="flex items-center gap-2">
              <span className="w-6 text-muted">{idx + 1}.</span>
              <select value={l.ingredient_id} onChange={(e) => update(l.key, { ingredient_id: e.target.value })} className={INPUT}>
                <option value="">Chọn nguyên liệu...</option>
                {ingredients.map((i) => (
                  <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                ))}
              </select>
              {lines.length > 1 && (
                <button type="button" aria-label="Xóa dòng" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="h-12 w-12 shrink-0 rounded-xl text-xl text-red-600 hover:bg-red-50">
                  ✕
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className={LABEL}>
                Số lượng{unit && ` (${unit})`}
                <input inputMode="decimal" value={l.qty} onChange={(e) => update(l.key, { qty: e.target.value })} className={INPUT} />
              </label>
              <label className={LABEL}>
                Tổng tiền (đ)
                <input inputMode="numeric" value={l.total_price} onChange={(e) => update(l.key, { total_price: e.target.value })} className={INPUT} />
              </label>
            </div>
            {qty > 0 && price >= 0 && (
              <p className="text-sm text-muted">
                Đơn giá lô: <b className="text-foreground">{formatUnitCost(price / qty)}</b>{unit && ` / ${unit}`}
              </p>
            )}
          </div>
        );
      })}
      <button type="button" onClick={() => setLines((ls) => [...ls, blank()])} className={BTN_GHOST}>
        + Thêm dòng
      </button>

      <label className={LABEL}>
        Ghi chú
        <input name="note" className={INPUT} />
      </label>

      <div className="flex items-center justify-between rounded-xl bg-brand-soft px-4 py-3 text-lg">
        <span>Tổng phiên</span>
        <b>{formatVnd(total)}</b>
      </div>
      {state?.error && <p className="rounded-xl bg-red-50 px-4 py-3 text-red-700">{state.error}</p>}
      <button disabled={pending} className={BTN}>{pending ? "Đang lưu..." : "Lưu phiên đi chợ"}</button>
    </form>
  );
}
