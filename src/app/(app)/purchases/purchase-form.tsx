"use client";

import Link from "next/link";
import { submitNoReset } from "@/components/action-form";
import { useActionState, useRef, useState } from "react";
import { BTN, BTN_DANGER, BTN_GHOST, CARD, INPUT, LABEL } from "@/components/ui";
import { formatQty, formatUnitCost, formatVnd, parseQty, parseVnd } from "@/lib/format";
import type { ActionState, Ingredient } from "@/lib/types";
import { createPurchase, deletePurchase, updatePurchase } from "./actions";

type Line = { key: number; id?: string; ingredient_id: string; qty: string; total_price: string };

/** Lô đã dùng cho đơn: chỉ hiện, không sửa. */
export type LockedLine = { id: string; name: string; unit: string; qty: number; total_price: number; unit_cost: number };

export type PurchaseInitial = {
  id: string;
  bought_at: string; // giá trị datetime-local giờ VN
  store: string;
  note: string;
  lines: { id: string; ingredient_id: string; qty: number; total_price: number }[];
  locked: LockedLine[];
};

let nextKey = 1;
const blank = (): Line => ({ key: nextKey++, ingredient_id: "", qty: "", total_price: "" });

const FIELD = "input, select";

export function PurchaseForm({
  ingredients,
  defaultTime,
  initial,
}: {
  ingredients: Ingredient[];
  defaultTime: string;
  initial?: PurchaseInitial;
}) {
  const editing = Boolean(initial);
  const save = initial ? updatePurchase.bind(null, initial.id) : createPurchase;
  const [state, action, pending] = useActionState<ActionState, FormData>(save, undefined);
  const [delState, delAction, deleting] = useActionState<ActionState, FormData>(
    deletePurchase.bind(null, initial?.id ?? ""),
    undefined,
  );
  const [lines, setLines] = useState<Line[]>(() =>
    initial
      ? initial.lines.map((l) => ({
          key: nextKey++,
          id: l.id,
          ingredient_id: l.ingredient_id,
          qty: String(Number(l.qty)),
          total_price: String(Number(l.total_price)),
        }))
      : [blank()],
  );
  const locked = initial?.locked ?? [];
  const dateLocked = locked.length > 0;

  // Enter trong ô nhập (kể cả Enter chốt chữ của bộ gõ tiếng Việt) không được lưu phiên:
  // chuyển sang ô kế tiếp. Chỉ nút "Lưu" mới lưu.
  const lastEnter = useRef(0);
  const onKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    const t = e.target as HTMLElement;
    if (e.key !== "Enter" || t.tagName !== "INPUT") return;
    lastEnter.current = Date.now();
    if (e.nativeEvent.isComposing) return;
    e.preventDefault();
    const fields = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(FIELD)).filter(
      (el) => !(el as HTMLInputElement).disabled && (el as HTMLInputElement).type !== "hidden",
    );
    fields[fields.indexOf(t) + 1]?.focus();
  };
  const submit = submitNoReset(action);
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (Date.now() - lastEnter.current < 500) {
      e.preventDefault();
      return;
    }
    submit(e);
  };

  const update = (key: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const total =
    locked.reduce((s, l) => s + Number(l.total_price), 0) +
    lines.reduce((s, l) => s + (parseVnd(l.total_price) || 0), 0);
  const unitOf = (id: string) => ingredients.find((i) => i.id === id)?.unit ?? "";
  const payload = lines.map((l) => ({ id: l.id, ingredient_id: l.ingredient_id, qty: l.qty, total_price: l.total_price }));
  // Chỉ nguyên liệu đang dùng, cộng nguyên liệu đã ngừng nhưng có sẵn trong phiên đang sửa.
  const options = ingredients.filter((i) => i.active || initial?.lines.some((l) => l.ingredient_id === i.id));

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={onSubmit} onKeyDown={onKeyDown} className="flex flex-col gap-4">
        <input type="hidden" name="lines" value={JSON.stringify(payload)} />
        <div className="grid grid-cols-2 gap-3">
          <label className={LABEL}>
            Ngày giờ đi chợ
            <input
              type="datetime-local"
              name="bought_at"
              required
              defaultValue={initial?.bought_at ?? defaultTime}
              readOnly={dateLocked}
              className={`${INPUT} ${dateLocked ? "bg-brand-soft/40 text-muted" : ""}`}
            />
            {dateLocked && <span className="text-xs">Đã có hàng dùng cho đơn nên không đổi ngày.</span>}
          </label>
          <label className={LABEL}>
            Nơi mua
            <input name="store" defaultValue={initial?.store} placeholder="Chợ, Bách Hóa Xanh..." className={INPUT} />
          </label>
        </div>

        {locked.length > 0 && (
          <div className="flex flex-col gap-2">
            <h3 className="mt-2 font-semibold">Đã dùng cho đơn ({locked.length})</h3>
            <p className="-mt-1 text-sm text-muted">Hàng này đã dùng làm bánh nên giữ nguyên, không sửa, không xóa.</p>
            {locked.map((l) => (
              <div key={l.id} className={`${CARD} flex justify-between gap-2 bg-brand-soft/30`}>
                <span>
                  <b>{l.name}</b>
                  <span className="text-muted"> · {formatQty(l.qty)} {l.unit} · {formatVnd(l.total_price)}</span>
                </span>
                <span className="text-sm text-muted">{formatUnitCost(l.unit_cost)} / {l.unit}</span>
              </div>
            ))}
          </div>
        )}

        <h3 className="mt-2 font-semibold">{editing ? `Các dòng sửa được (${lines.length})` : `Các dòng (${lines.length})`}</h3>
        {lines.map((l, idx) => {
          const qty = parseQty(l.qty);
          const price = parseVnd(l.total_price);
          const unit = unitOf(l.ingredient_id);
          return (
            <div key={l.key} className={`${CARD} flex flex-col gap-3`} data-testid="purchase-line">
              <div className="flex items-center gap-2">
                <span className="w-6 text-muted">{idx + 1}.</span>
                <select
                  aria-label={`Nguyên liệu dòng ${idx + 1}`}
                  value={l.ingredient_id}
                  onChange={(e) => update(l.key, { ingredient_id: e.target.value })}
                  className={INPUT}
                >
                  <option value="">Chọn nguyên liệu...</option>
                  {options.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.unit}){i.active ? "" : " · ngừng dùng"}
                    </option>
                  ))}
                </select>
                {(lines.length > 1 || editing) && (
                  <button
                    type="button"
                    aria-label={`Xóa dòng ${idx + 1}`}
                    onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                    className="h-12 w-12 shrink-0 rounded-xl text-xl text-red-600 hover:bg-red-50"
                  >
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
                  Đơn giá: <b className="text-foreground">{formatUnitCost(price / qty)}</b>{unit && ` / ${unit}`}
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
          <input name="note" defaultValue={initial?.note} className={INPUT} />
        </label>

        <div className="flex items-center justify-between rounded-xl bg-brand-soft px-4 py-3 text-lg">
          <span>Tổng phiên</span>
          <b>{formatVnd(total)}</b>
        </div>
        {state?.error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-red-700">{state.error}</p>}
        <div className="flex gap-3">
          {initial && (
            <Link href={`/purchases?id=${initial.id}`} scroll={false} className={`${BTN_GHOST} flex-1`}>
              Hủy
            </Link>
          )}
          <button disabled={pending} className={`${BTN} flex-1`}>
            {pending ? "Đang lưu..." : editing ? "Lưu thay đổi" : "Lưu phiên đi chợ"}
          </button>
        </div>
      </form>

      {initial && locked.length === 0 && (
        <form
          onSubmit={submitNoReset(delAction, "Xóa cả phiên đi chợ này? Hàng của phiên sẽ bị bỏ khỏi kho.")}
          className="mt-4 border-t border-line pt-4"
        >
          {delState?.error && <p role="alert" className="mb-2 rounded-xl bg-red-50 px-4 py-3 text-red-700">{delState.error}</p>}
          <button disabled={deleting} className={`${BTN_DANGER} w-full`}>
            {deleting ? "Đang xóa..." : "Xóa cả phiên"}
          </button>
        </form>
      )}
    </div>
  );
}
