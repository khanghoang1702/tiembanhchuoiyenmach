"use client";

import { useState } from "react";
import { INPUT, LABEL } from "@/components/ui";
import type { Ingredient, IngredientKind } from "@/lib/types";

const UNIT_GROUPS = [
  { label: "Khối lượng", units: ["g", "kg"] },
  { label: "Thể tích", units: ["ml", "l"] },
  { label: "Chiều dài", units: ["cm", "m"] },
  { label: "Đếm", units: ["cái", "quả", "hộp", "túi", "gói"] },
];
const ALL_UNITS = UNIT_GROUPS.flatMap((g) => g.units);

/** Ô nhập dùng chung cho thêm và sửa nguyên liệu. Đổi loại thì gợi ý đơn vị: nguyên liệu = g, bao bì = cái. */
export function IngredientFields({ value }: { value?: Partial<Ingredient> }) {
  const [kind, setKind] = useState<IngredientKind>(value?.kind ?? "ingredient");
  const [unit, setUnit] = useState(value?.unit ?? "g");

  const changeKind = (k: IngredientKind) => {
    setKind(k);
    if (k === "packaging" && ["g", "kg", "ml", "l"].includes(unit)) setUnit("cái");
    if (k === "ingredient" && unit === "cái") setUnit("g");
  };

  return (
    <>
      <label className={LABEL}>
        Tên
        <input name="name" required defaultValue={value?.name} placeholder="Chuối sứ" className={INPUT} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={LABEL}>
          Loại
          <select name="kind" value={kind} onChange={(e) => changeKind(e.target.value as IngredientKind)} className={INPUT}>
            <option value="ingredient">Nguyên liệu</option>
            <option value="packaging">Bao bì (hộp, túi, muỗng)</option>
          </select>
        </label>
        <label className={LABEL}>
          Đơn vị
          <select name="unit" value={unit} onChange={(e) => setUnit(e.target.value)} className={INPUT}>
            {!ALL_UNITS.includes(unit) && <option value={unit}>{unit}</option>}
            {UNIT_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.units.map((u) => <option key={u} value={u}>{u}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      </div>
      {kind === "ingredient" && (
        <div className="grid grid-cols-2 gap-3">
          <label className={LABEL}>
            Kcal / 100 g
            <input name="kcal_per_100g" inputMode="decimal" defaultValue={value?.kcal_per_100g ?? ""} className={INPUT} />
          </label>
          <label className={LABEL}>
            Fat (g) / 100 g
            <input name="fat_per_100g" inputMode="decimal" defaultValue={value?.fat_per_100g ?? ""} className={INPUT} />
          </label>
        </div>
      )}
      <label className={LABEL}>
        Báo sắp hết khi tồn dưới ({unit})
        <input name="low_stock_at" inputMode="decimal" defaultValue={value?.low_stock_at ?? ""} placeholder="Bỏ trống nếu không cần" className={INPUT} />
      </label>
      {kind === "ingredient" && <p className="-mt-2 text-sm text-muted">Kcal và fat chỉ tính được khi đơn vị là g, kg, ml, l.</p>}
    </>
  );
}
