"use client";

import { submitNoReset } from "@/components/action-form";
import { useActionState, useState } from "react";
import { BTN, CARD, INPUT, LABEL } from "@/components/ui";
import { formatVnd, parseVnd } from "@/lib/format";
import { confirmOrder } from "./actions";

export type SellProduct = { id: string; name: string; retail_price: number; cost: number | null; possible: number | null };
export type SellConfig = {
  comboPrice: number;
  bagMax: number;
  bagCost: number | null;
  bagReady: boolean;
  /** Khấu hao thiết bị mỗi ổ, đã gộp trong cost; null = chưa đặt số ổ dự kiến. */
  depPerLoaf: number | null;
  pack: { costPerTrip: number; tripsLeft: number } | null;
};

function Stepper({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="font-medium">{label}</span>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={`Bớt ${label}`} onClick={() => onChange(Math.max(0, value - 1))}
          className="h-12 w-12 rounded-xl border border-line bg-card text-2xl hover:bg-brand-soft disabled:opacity-40" disabled={value === 0}>−</button>
        <span className="w-10 text-center text-xl font-bold tabular-nums">{value}</span>
        <button type="button" aria-label={`Thêm ${label}`} onClick={() => onChange(value + 1)}
          className="h-12 w-12 rounded-xl bg-brand text-2xl text-brand-ink hover:opacity-90">+</button>
      </div>
    </div>
  );
}

function Segment<T extends string>({ value, options, onChange }: { value: T | ""; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="grid gap-1 rounded-xl bg-brand-soft/60 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={`min-h-11 rounded-lg px-2 text-base font-medium ${value === o.value ? "bg-card shadow-sm text-foreground" : "text-muted"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SellForm({ products, config }: { products: SellProduct[]; config: SellConfig }) {
  const [state, action, pending] = useActionState(confirmOrder, undefined);
  const [singles, setSingles] = useState<Record<string, number>>({});
  const [gifts, setGifts] = useState<Record<string, number>>({});
  const [combos, setCombos] = useState(0);
  const [bagsManual, setBagsManual] = useState<number | null>(null);
  const [shipMode, setShipMode] = useState<"none" | "pack" | "manual">("none");
  const [shipFee, setShipFee] = useState("");
  const [shipCost, setShipCost] = useState("");
  const [method, setMethod] = useState<"bank" | "cash" | "">("");
  const [note, setNote] = useState("");
  const [soldAt, setSoldAt] = useState("");

  const comboOk = products.length === 2;
  const paidLoaves = products.reduce((s, p) => s + (singles[p.id] ?? 0), 0) + combos * 2;
  const giftLoaves = products.reduce((s, p) => s + (gifts[p.id] ?? 0), 0);
  const autoBags = Math.ceil(paidLoaves / config.bagMax);
  const bags = bagsManual ?? autoBags;

  const subtotal = products.reduce((s, p) => s + (singles[p.id] ?? 0) * Number(p.retail_price), 0) + combos * config.comboPrice;
  const fee = parseVnd(shipFee) || 0;
  const costKnown = products.every((p) => p.cost !== null) && (bags === 0 || config.bagCost !== null);
  const loafCogs = products.reduce((s, p) => s + ((singles[p.id] ?? 0) + combos) * (p.cost ?? 0), 0);
  const giftCogs = products.reduce((s, p) => s + (gifts[p.id] ?? 0) * (p.cost ?? 0), 0);
  const cogs = loafCogs + bags * (config.bagCost ?? 0);
  const shipCostVal = shipMode === "pack" ? (config.pack?.costPerTrip ?? 0) : shipMode === "manual" ? parseVnd(shipCost) || 0 : 0;
  const profit = subtotal + fee - cogs - shipCostVal;

  // Gợi ý: có cả 2 vị lẻ thì gộp thành combo.
  const pairable = comboOk && config.comboPrice > 0 ? Math.min(...products.map((p) => singles[p.id] ?? 0)) : 0;
  const mergeCombo = () => {
    setSingles((s) => Object.fromEntries(products.map((p) => [p.id, (s[p.id] ?? 0) - pairable])));
    setCombos((c) => c + pairable);
  };

  const payload = {
    payment_method: method,
    singles: products.map((p) => ({ product_id: p.id, qty: singles[p.id] ?? 0 })),
    gifts: products.map((p) => ({ product_id: p.id, qty: gifts[p.id] ?? 0 })),
    combos,
    bags: bagsManual,
    ship_mode: shipMode,
    ship_fee: fee,
    ship_cost: shipMode === "manual" ? parseVnd(shipCost) || 0 : 0,
    note,
    sold_at: soldAt,
  };

  return (
    <form onSubmit={submitNoReset(action)} className="grid items-start gap-5 lg:grid-cols-[1fr_22rem]">
      <input type="hidden" name="order" value={JSON.stringify(payload)} />

      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {products.map((p) => (
            <div key={p.id} className={`${CARD} flex flex-col gap-3`}>
              <div className="flex items-baseline justify-between">
                <h2 className="text-xl font-bold">{p.name}</h2>
                <span className="text-muted">{formatVnd(p.retail_price)}</span>
              </div>
              <Stepper label="Bán lẻ" value={singles[p.id] ?? 0} onChange={(n) => setSingles((s) => ({ ...s, [p.id]: n }))} />
              <Stepper label="Tặng" value={gifts[p.id] ?? 0} onChange={(n) => setGifts((s) => ({ ...s, [p.id]: n }))} />
              {p.possible !== null && <p className="text-sm text-muted">Kho còn làm được khoảng {p.possible} ổ</p>}
            </div>
          ))}
        </div>

        {comboOk && (
          <div className={`${CARD} flex flex-col gap-2`}>
            <Stepper label={`Combo (1 ${products.map((p) => p.name).join(" + 1 ")})`} value={combos} onChange={setCombos} />
            <p className="text-sm text-muted">
              {config.comboPrice > 0 ? `${formatVnd(config.comboPrice)} / combo, chia đều 2 ổ.` : "Chưa đặt giá combo (trang Công thức)."}
            </p>
            {pairable > 0 && (
              <button type="button" onClick={mergeCombo} className="rounded-xl bg-amber-50 px-3 py-2 text-left text-amber-900">
                Đang có cả 2 vị bán lẻ. Bấm để gộp {pairable} cặp thành combo.
              </button>
            )}
          </div>
        )}

        <div className={`${CARD} flex flex-col gap-3`}>
          <h3 className="font-semibold">Ship</h3>
          <Segment
            value={shipMode}
            onChange={setShipMode}
            options={[
              { value: "none", label: "Không ship" },
              { value: "pack", label: "Gói Ahamove" },
              { value: "manual", label: "Tự nhập" },
            ]}
          />
          {shipMode === "pack" && (
            <p className="text-sm text-muted">
              {config.pack
                ? `${formatVnd(config.pack.costPerTrip)} / chuyến, gói còn ${config.pack.tripsLeft} chuyến.`
                : "Chưa có gói ship còn chuyến. Thêm ở Cài đặt."}
            </p>
          )}
          {shipMode !== "none" && (
            <div className="grid grid-cols-2 gap-3">
              <label className={LABEL}>
                Phí ship thu khách (đ)
                <input inputMode="numeric" value={shipFee} onChange={(e) => setShipFee(e.target.value)} placeholder="0" className={INPUT} />
              </label>
              {shipMode === "manual" && (
                <label className={LABEL}>
                  Chi phí ship thật (đ)
                  <input inputMode="numeric" value={shipCost} onChange={(e) => setShipCost(e.target.value)} placeholder="0" className={INPUT} />
                </label>
              )}
            </div>
          )}
        </div>

        <div className={`${CARD} flex flex-col gap-3`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold">Túi xách</h3>
              <p className="text-sm text-muted">
                {bagsManual === null ? `Tự tính: ${config.bagMax} ổ / túi, bánh tặng không tính.` : "Đang sửa tay."}
                {!config.bagReady && bags > 0 && <span className="text-red-600"> Chưa chọn túi trong Cài đặt.</span>}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button type="button" aria-label="Bớt túi" onClick={() => setBagsManual(Math.max(0, bags - 1))} className="h-12 w-12 rounded-xl border border-line bg-card text-2xl hover:bg-brand-soft">−</button>
              <span className="w-10 text-center text-xl font-bold tabular-nums">{bags}</span>
              <button type="button" aria-label="Thêm túi" onClick={() => setBagsManual(bags + 1)} className="h-12 w-12 rounded-xl border border-line bg-card text-2xl hover:bg-brand-soft">+</button>
            </div>
          </div>
          {bagsManual !== null && (
            <button type="button" onClick={() => setBagsManual(null)} className="self-start text-sm font-medium text-brand">Về tự tính ({autoBags})</button>
          )}
        </div>

        <div className={`${CARD} flex flex-col gap-3`}>
          <label className={LABEL}>
            Ghi chú (tên khách, địa chỉ...)
            <input value={note} onChange={(e) => setNote(e.target.value)} className={INPUT} />
          </label>
          <label className={LABEL}>
            Giờ bán (bỏ trống = bây giờ; dùng khi nhập lại đơn cũ)
            <input type="datetime-local" value={soldAt} onChange={(e) => setSoldAt(e.target.value)} className={INPUT} />
          </label>
        </div>
      </div>

      <aside className={`${CARD} flex flex-col gap-3 lg:sticky lg:top-6`}>
        <h3 className="text-lg font-bold">Tóm tắt</h3>
        <dl className="flex flex-col gap-1.5">
          <Row label={`Bánh (${paidLoaves} ổ${giftLoaves ? ` + ${giftLoaves} tặng` : ""})`} value={formatVnd(subtotal)} />
          {fee > 0 && <Row label="Ship thu khách" value={formatVnd(fee)} />}
          <Row label="Khách trả" value={formatVnd(subtotal + fee)} strong />
          <hr className="my-1 border-line" />
          <Row label={`Giá vốn (gồm ${bags} túi${config.depPerLoaf ? ", khấu hao thiết bị" : ""})`} value={costKnown ? `−${formatVnd(cogs)}` : "chưa đủ giá"} muted />
          {shipCostVal > 0 && <Row label="Chi phí ship" value={`−${formatVnd(shipCostVal)}`} muted />}
          <Row label="Lãi ước tính" value={costKnown ? formatVnd(profit) : "—"} strong tone={profit < 0 ? "red" : "green"} />
          {giftLoaves > 0 && <Row label="Giá vốn bánh tặng (chi phí kỳ)" value={formatVnd(giftCogs)} muted />}
        </dl>

        <h3 className="mt-2 font-semibold">Thanh toán</h3>
        <Segment
          value={method}
          onChange={setMethod}
          options={[
            { value: "bank", label: "Chuyển khoản" },
            { value: "cash", label: "Tiền mặt" },
          ]}
        />

        {state?.error && <p className="rounded-xl bg-red-50 px-4 py-3 text-red-700">{state.error}</p>}
        <button disabled={pending || paidLoaves + giftLoaves === 0 || !method} className={`${BTN} min-h-14 text-lg`}>
          {pending ? "Đang chốt..." : "Chốt đơn"}
        </button>
        <p className="text-sm text-muted">Giá vốn chốt theo hàng trong kho lúc bấm. Thiếu hàng thì không tạo được đơn.</p>
      </aside>
    </form>
  );
}

function Row({ label, value, strong, muted, tone }: { label: string; value: string; strong?: boolean; muted?: boolean; tone?: "red" | "green" }) {
  return (
    <div className={`flex justify-between gap-3 ${muted ? "text-muted" : ""}`}>
      <dt>{label}</dt>
      <dd className={`tabular-nums ${strong ? "text-lg font-bold" : ""} ${tone === "red" ? "text-red-600" : tone === "green" ? "text-green-700" : ""}`}>{value}</dd>
    </div>
  );
}
