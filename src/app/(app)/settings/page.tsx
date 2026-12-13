import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { BTN_DANGER, CARD, ErrorBox, INPUT, LABEL, NUM, PageHeader, Skeleton, TABLE, TABLE_WRAP, TD, TH } from "@/components/ui";
import { formatDateVN, formatVnd, todayVN } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { appUrl, payosConfigured, WEBHOOK_PATH } from "@/lib/payos";
import { EnableNotifications } from "../payment-listener";
import { addShippingPack, deleteShippingPack, registerPayosWebhook, saveBagSettings, savePayosMinutes } from "./actions";
import { HELP } from "@/components/help";

async function Settings() {
  const supabase = await createClient();
  const [{ data: settings, error }, { data: packaging }, { data: packs }] = await Promise.all([
    supabase.from("app_settings").select("key, value").in("key", ["bag_ingredient_id", "bag_max_loaves"]),
    supabase.from("ingredients").select("id, name, unit").eq("kind", "packaging").eq("active", true).order("name"),
    supabase.from("shipping_packs").select("*").order("bought_at", { ascending: false }),
  ]);
  if (error) return <ErrorBox message={error.message} />;
  const get = (k: string) => (settings ?? []).find((s) => s.key === k)?.value ?? null;
  const bagId = (get("bag_ingredient_id") as string | null) ?? "";
  const bagMax = Number(get("bag_max_loaves") ?? 2);

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <div className={`${CARD} flex flex-col gap-3`}>
        <h2 className="text-lg font-bold">Túi xách</h2>
        <ActionForm action={saveBagSettings} submitLabel="Lưu">
          <label className={LABEL}>
            Túi là bao bì nào
            <select name="bag_ingredient_id" defaultValue={bagId} className={INPUT}>
              <option value="">Chưa chọn</option>
              {(packaging ?? []).map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>
              ))}
            </select>
          </label>
          <label className={LABEL}>
            Số ổ tối đa mỗi túi
            <input name="bag_max_loaves" type="number" min={1} defaultValue={bagMax} className={INPUT} />
          </label>
          <p className="-mt-2 text-sm text-muted">Mỗi đơn trừ số túi = số ổ bán chia {bagMax}, làm tròn lên. Hộp nằm trong công thức.</p>
        </ActionForm>
      </div>

      <div className={`${CARD} flex flex-col gap-3`}>
        <h2 className="text-lg font-bold">Gói ship</h2>
        <ActionForm action={addShippingPack} submitLabel="Thêm gói" resetOnOk>
          <div className="grid grid-cols-3 gap-2">
            <label className={LABEL}>
              Giá gói (đ)
              <input name="price" inputMode="numeric" placeholder="45000" className={INPUT} />
            </label>
            <label className={LABEL}>
              Số chuyến
              <input name="trips_total" type="number" min={1} placeholder="20" className={INPUT} />
            </label>
            <label className={LABEL}>
              Ngày mua
              <input name="bought_at" type="date" defaultValue={todayVN()} className={INPUT} />
            </label>
          </div>
        </ActionForm>
        {(packs ?? []).length > 0 && (
          <div className={TABLE_WRAP}>
            <table className={TABLE}>
              <thead>
                <tr>
                  <th className={TH}>Ngày mua</th>
                  <th className={`${TH} ${NUM}`}>Giá</th>
                  <th className={`${TH} ${NUM}`}>Đã dùng</th>
                  <th className={`${TH} ${NUM}`}>/ chuyến</th>
                  <th className={TH}></th>
                </tr>
              </thead>
              <tbody>
                {(packs ?? []).map((p) => (
                  <tr key={p.id}>
                    <td className={TD}>{formatDateVN(p.bought_at)}</td>
                    <td className={`${TD} ${NUM}`}>{formatVnd(p.price)}</td>
                    <td className={`${TD} ${NUM}`}>{p.trips_used}/{p.trips_total}</td>
                    <td className={`${TD} ${NUM}`}>{formatVnd(Number(p.price) / p.trips_total)}</td>
                    <td className={`${TD} text-right`}>
                      {p.trips_used === 0 && (
                        <ActionForm action={deleteShippingPack.bind(null, p.id)} submitLabel="Xóa" pendingLabel="..." buttonClass={`${BTN_DANGER} min-h-10`} confirmText="Xóa gói ship này?" className="" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-sm text-muted">Đơn chọn “Gói Ahamove” lấy chuyến từ gói mua sớm nhất còn chuyến.</p>
      </div>
    </div>
  );
}


async function PayosSettings() {
  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("value").eq("key", "payos_link_minutes").maybeSingle();
  const hours = Number(data?.value ?? 1440) / 60;
  const ready = payosConfigured();
  const url = `${appUrl()}${WEBHOOK_PATH}`;
  return (
    <div className={`${CARD} flex flex-col gap-3 lg:col-span-2`}>
      <h2 className="text-lg font-bold">Chuyển khoản payOS</h2>
      <p className={ready ? "text-green-800" : "text-red-700"}>
        {ready ? "✓ Đã có khóa payOS trên server." : "Chưa có khóa payOS. Điền PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY vào .env.local rồi chạy lại app."}
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <div className="text-sm font-medium text-muted">Địa chỉ webhook (payOS gọi khi có tiền vào)</div>
          <code className="break-all rounded-xl bg-brand-soft px-3 py-2">{url}</code>
          <ActionForm action={registerPayosWebhook} submitLabel="Đăng ký webhook với payOS" pendingLabel="Đang đăng ký..." />
        </div>
        <ActionForm action={savePayosMinutes} submitLabel="Lưu">
          <label className={LABEL}>
            Mã QR dùng được trong (giờ)
            <input name="hours" inputMode="decimal" defaultValue={String(hours).replace(".", ",")} className={INPUT} />
          </label>
          <p className="-mt-2 text-sm text-muted">Hết hạn thì bấm “Tạo mã mới” trong đơn. Mã cũ khách lỡ trả vẫn khớp đúng đơn.</p>
        </ActionForm>
      </div>
      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <div className="font-semibold">Thông báo khi nhận tiền</div>
        <p className="text-sm text-muted">App đang mở sẽ hiện thông báo và kêu “ting”. Bật thêm thông báo hệ thống để thấy cả khi đang ở tab khác.</p>
        <EnableNotifications />
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <section>
      <PageHeader title="Cài đặt" help={HELP.settings} />
      <div className="flex flex-col gap-5">
        <Suspense fallback={<Skeleton rows={6} />}>
          <Settings />
        </Suspense>
        <Suspense fallback={<Skeleton rows={3} />}>
          <PayosSettings />
        </Suspense>
      </div>
    </section>
  );
}
