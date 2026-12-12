"use client";

import { submitNoReset } from "@/components/action-form";
import { useActionState, useState } from "react";
import { BTN, BTN_GHOST, INPUT, LABEL } from "@/components/ui";
import type { Ingredient } from "@/lib/types";
import { saveRecipeVersion } from "./actions";

type Item = { key: number; ingredient_id: string; qty: string };
let nextKey = 1;

export function RecipeForm({
  productId,
  ingredients,
  initialItems,
  defaultDate,
  editing,
}: {
  productId: string;
  ingredients: Ingredient[];
  initialItems: { ingredient_id: string; qty_per_loaf: number }[];
  defaultDate: string;
  editing: boolean;
}) {
  const [state, action, pending] = useActionState(saveRecipeVersion, undefined);
  const [items, setItems] = useState<Item[]>(() =>
    initialItems.length
      ? initialItems.map((i) => ({ key: nextKey++, ingredient_id: i.ingredient_id, qty: String(Number(i.qty_per_loaf)) }))
      : [{ key: nextKey++, ingredient_id: "", qty: "" }],
  );
  const update = (key: number, patch: Partial<Item>) =>
    setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const unitOf = (id: string) => ingredients.find((i) => i.id === id)?.unit ?? "";
  const payload = items.map((i) => ({ ingredient_id: i.ingredient_id, qty: i.qty }));

  return (
    <form onSubmit={submitNoReset(action)} className="flex flex-col gap-4">
      <input type="hidden" name="product_id" value={productId} />
      <input type="hidden" name="items" value={JSON.stringify(payload)} />
      <label className={LABEL}>
        Áp dụng từ ngày
        <input type="date" name="effective_from" required defaultValue={defaultDate} readOnly={editing} className={INPUT} />
      </label>
      <p className="-mt-2 text-sm text-muted">
        {editing ? "Đang sửa phiên bản của ngày này." : "Đơn bán từ ngày này dùng công thức mới; đơn trước đó giữ bản cũ."}
      </p>
      <label className={LABEL}>
        Ghi chú
        <input name="note" placeholder="Ví dụ: đổi socola thanh sang socola nút" className={INPUT} />
      </label>

      <h3 className="mt-2 font-semibold">Định mức cho 1 ổ (kể cả hộp)</h3>
      {items.map((it) => {
        const unit = unitOf(it.ingredient_id);
        return (
          <div key={it.key} className="grid grid-cols-[1fr_7rem_auto] items-center gap-2">
            <select value={it.ingredient_id} onChange={(e) => update(it.key, { ingredient_id: e.target.value })} className={INPUT}>
              <option value="">Chọn nguyên liệu...</option>
              {ingredients.map((i) => (
                <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
              ))}
            </select>
            <input
              inputMode="decimal"
              aria-label="Số lượng mỗi ổ"
              placeholder={unit || "SL"}
              value={it.qty}
              onChange={(e) => update(it.key, { qty: e.target.value })}
              className={INPUT}
            />
            <button
              type="button"
              aria-label="Xóa"
              disabled={items.length === 1}
              onClick={() => setItems((xs) => xs.filter((x) => x.key !== it.key))}
              className="h-12 w-12 rounded-xl text-xl text-red-600 hover:bg-red-50 disabled:opacity-30"
            >
              ✕
            </button>
          </div>
        );
      })}
      <button type="button" onClick={() => setItems((xs) => [...xs, { key: nextKey++, ingredient_id: "", qty: "" }])} className={BTN_GHOST}>
        + Thêm nguyên liệu
      </button>

      {state?.error && <p className="rounded-xl bg-red-50 px-4 py-3 text-red-700">{state.error}</p>}
      <button disabled={pending} className={BTN}>{pending ? "Đang lưu..." : "Lưu công thức"}</button>
    </form>
  );
}
