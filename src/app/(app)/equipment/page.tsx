import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { Drawer } from "@/components/drawer";
import { RowLink } from "@/components/row-link";
import {
  BTN_DANGER, BTN_GHOST, Badge, CARD, Empty, ErrorBox, INPUT, LABEL, LinkButton, NUM, PageHeader, Skeleton, Stat,
  TABLE, TABLE_WRAP, TD, TH, param,
} from "@/components/ui";
import { HELP } from "@/components/help";
import { depreciationPerLoaf } from "@/lib/depreciation";
import { formatPlainDate, formatVnd, todayVN } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { Equipment, EquipmentStatus } from "@/lib/types";
import { createEquipment, deleteEquipment, updateEquipment, updateLoavesPerMonth } from "./actions";

type SP = Promise<Record<string, string | string[] | undefined>>;

function statusBadge(e: EquipmentStatus) {
  if (e.in_use) return <Badge tone="green">Đang khấu hao</Badge>;
  if (e.disposed_at) return <Badge>Đã thanh lý</Badge>;
  if (e.bought_at > todayVN()) return <Badge tone="brand">Chưa tới ngày mua</Badge>;
  return <Badge>Hết khấu hao</Badge>;
}

/** Tổng khấu hao tháng + số ổ dự kiến + khấu hao mỗi ổ. */
async function Summary() {
  const supabase = await createClient();
  const [{ data: rows }, { data: setting }, perLoaf] = await Promise.all([
    supabase.from("equipment_status").select("monthly, in_use"),
    supabase.from("app_settings").select("value").eq("key", "loaves_per_month").maybeSingle(),
    depreciationPerLoaf(supabase),
  ]);
  const monthly = ((rows ?? []) as Pick<EquipmentStatus, "monthly" | "in_use">[])
    .filter((r) => r.in_use)
    .reduce((s, r) => s + Number(r.monthly), 0);
  const loaves = setting?.value == null ? "" : String(setting.value);

  return (
    <div className="mb-6 grid gap-4 md:grid-cols-[1fr_1fr_1.3fr]">
      <Stat label="Khấu hao mỗi tháng" value={formatVnd(monthly)} />
      <Stat
        label="Khấu hao mỗi ổ"
        value={perLoaf === null ? "Chưa đặt số ổ" : formatVnd(perLoaf)}
        tone={perLoaf === null ? "red" : undefined}
      />
      <div className={CARD}>
        <ActionForm action={updateLoavesPerMonth} submitLabel="Lưu" buttonClass={BTN_GHOST} className="grid grid-cols-[1fr_auto] items-end gap-2">
          <label className={LABEL}>
            Số ổ dự kiến bán mỗi tháng
            <input name="loaves_per_month" inputMode="numeric" defaultValue={loaves} placeholder="VD: 300" className={INPUT} />
          </label>
        </ActionForm>
        <p className="mt-2 text-sm text-muted">Khấu hao mỗi ổ = khấu hao tháng / số ổ này, cộng vào giá vốn từng ổ lúc chốt đơn.</p>
      </div>
    </div>
  );
}

async function EquipmentTable({ searchParams }: { searchParams: SP }) {
  const selected = param(await searchParams, "id");
  const supabase = await createClient();
  const { data, error } = await supabase.from("equipment_status").select("*").order("bought_at", { ascending: false });
  if (error) return <ErrorBox message={error.message} />;
  const rows = (data ?? []) as EquipmentStatus[];
  if (rows.length === 0) return <Empty>Chưa có thiết bị. Bấm “+ Thêm thiết bị”.</Empty>;

  return (
    <div className={TABLE_WRAP}>
      <table className={TABLE}>
        <thead>
          <tr>
            <th className={TH}>Tên</th>
            <th className={TH}>Ngày mua</th>
            <th className={`${TH} ${NUM}`}>Giá mua</th>
            <th className={`${TH} ${NUM}`}>Dùng</th>
            <th className={`${TH} ${NUM}`}>Khấu hao / tháng</th>
            <th className={`${TH} ${NUM}`}>Lũy kế</th>
            <th className={`${TH} ${NUM}`}>Còn lại</th>
            <th className={TH}>Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <RowLink key={e.id} href={`/equipment?id=${e.id}`} active={e.id === selected}>
              <td className={`${TD} font-semibold`}>{e.name}</td>
              <td className={`${TD} whitespace-nowrap`}>{formatPlainDate(e.bought_at)}</td>
              <td className={`${TD} ${NUM}`}>{formatVnd(e.price)}</td>
              <td className={`${TD} ${NUM}`}>{e.months_used}/{e.life_months} tháng</td>
              <td className={`${TD} ${NUM}`}>{formatVnd(e.monthly)}</td>
              <td className={`${TD} ${NUM}`}>{formatVnd(e.accumulated)}</td>
              <td className={`${TD} ${NUM} font-semibold`}>{formatVnd(e.remaining)}</td>
              <td className={TD}>{statusBadge(e)}</td>
            </RowLink>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EquipmentFields({ value }: { value?: Partial<Equipment> }) {
  return (
    <>
      <label className={LABEL}>
        Tên thiết bị
        <input name="name" required defaultValue={value?.name} placeholder="Lò nướng" className={INPUT} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={LABEL}>
          Ngày mua
          <input name="bought_at" type="date" required defaultValue={value?.bought_at ?? todayVN()} className={INPUT} />
        </label>
        <label className={LABEL}>
          Giá mua (đ)
          <input name="price" inputMode="numeric" required defaultValue={value?.price ?? ""} placeholder="3.000.000" className={INPUT} />
        </label>
      </div>
      <label className={LABEL}>
        Thời gian dùng dự kiến (tháng)
        <input name="life_months" inputMode="numeric" required defaultValue={value?.life_months ?? ""} placeholder="24" className={INPUT} />
      </label>
      <label className={LABEL}>
        Ngày thanh lý / ngừng dùng
        <input name="disposed_at" type="date" defaultValue={value?.disposed_at ?? ""} className={INPUT} />
      </label>
      <label className={LABEL}>
        Ghi chú
        <input name="note" defaultValue={value?.note ?? ""} className={INPUT} />
      </label>
      <p className="-mt-2 text-sm text-muted">Khấu hao đều mỗi tháng = giá mua / số tháng. Tháng mua tính là tháng đầu. Bỏ trống ngày thanh lý nếu vẫn dùng.</p>
    </>
  );
}

async function EditEquipment({ id }: { id: string }) {
  const supabase = await createClient();
  const { data } = await supabase.from("equipment_status").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const e = data as EquipmentStatus;

  return (
    <div className="flex flex-col gap-6">
      <div className={`${CARD} grid grid-cols-3 gap-2 text-center`}>
        <div>
          <div className="text-sm text-muted">Mỗi tháng</div>
          <div className="text-lg font-bold">{formatVnd(e.monthly)}</div>
        </div>
        <div>
          <div className="text-sm text-muted">Lũy kế ({e.months_used} th)</div>
          <div className="text-lg font-bold">{formatVnd(e.accumulated)}</div>
        </div>
        <div>
          <div className="text-sm text-muted">Còn lại</div>
          <div className="text-lg font-bold">{formatVnd(e.remaining)}</div>
        </div>
      </div>
      <ActionForm action={updateEquipment.bind(null, id)} submitLabel="Lưu">
        <EquipmentFields value={e} />
      </ActionForm>
      <p className="text-sm text-muted">Sửa giá hay số tháng chỉ đổi khấu hao của đơn chốt sau này; đơn cũ giữ nguyên.</p>
      <ActionForm
        action={deleteEquipment.bind(null, id)}
        submitLabel="Xóa thiết bị"
        pendingLabel="Đang xóa..."
        buttonClass={`${BTN_DANGER} w-full`}
        confirmText="Xóa thiết bị này? Thiết bị đã bán đi hoặc hỏng nên ghi ngày thanh lý thay vì xóa."
      />
    </div>
  );
}

async function EquipmentDrawer({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const id = param(sp, "id");
  if (param(sp, "new")) {
    return (
      <Drawer title="Thêm thiết bị" closeHref="/equipment">
        <ActionForm action={createEquipment} submitLabel="Thêm">
          <EquipmentFields />
        </ActionForm>
      </Drawer>
    );
  }
  if (!id) return null;
  return (
    <Drawer title="Thiết bị" closeHref="/equipment">
      <Suspense key={id} fallback={<Skeleton rows={6} />}>
        <EditEquipment id={id} />
      </Suspense>
    </Drawer>
  );
}

export default function EquipmentPage({ searchParams }: PageProps<"/equipment">) {
  return (
    <section>
      <PageHeader
        title="Thiết bị"
        subtitle="Thiết bị đã mua và khấu hao. Bấm một dòng để sửa."
        help={HELP.equipment}
        action={<LinkButton href="/equipment?new=1">+ Thêm thiết bị</LinkButton>}
      />
      <Suspense fallback={<Skeleton rows={2} />}>
        <Summary />
      </Suspense>
      <Suspense fallback={<Skeleton rows={4} />}>
        <EquipmentTable searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <EquipmentDrawer searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
