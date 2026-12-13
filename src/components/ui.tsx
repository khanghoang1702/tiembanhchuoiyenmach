import Link from "next/link";

export const INPUT =
  "min-h-12 w-full rounded-xl border border-line bg-card px-3.5 text-base outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";
export const LABEL = "flex flex-col gap-1.5 text-sm font-medium text-muted";
export const BTN =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-base font-semibold text-brand-ink hover:opacity-90 active:opacity-80 disabled:opacity-60";
export const BTN_GHOST =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line bg-card px-4 text-base font-medium hover:bg-brand-soft disabled:opacity-60";
export const BTN_DANGER =
  "inline-flex min-h-12 items-center justify-center rounded-xl border border-red-200 bg-red-50 px-4 text-base font-medium text-red-700 hover:bg-red-100 disabled:opacity-60";
export const CARD = "rounded-2xl border border-line bg-card p-4 shadow-sm";

// Bảng
export const TABLE_WRAP = "overflow-x-auto rounded-2xl border border-line bg-card shadow-sm";
export const TABLE = "w-full border-collapse text-left text-base";
export const TH = "whitespace-nowrap border-b border-line bg-brand-soft/40 px-4 py-3 text-sm font-semibold text-muted";
export const TD = "border-b border-line px-4 py-3 align-middle";
export const NUM = "text-right tabular-nums whitespace-nowrap";

export function PageHeader({
  title,
  subtitle,
  action,
  help,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  help?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold md:text-3xl">
          {title}
          {help && <HelpButton title={title}>{help}</HelpButton>}
        </h1>
        {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function LinkButton({ href, children, ghost }: { href: string; children: React.ReactNode; ghost?: boolean }) {
  return (
    <Link href={href} scroll={false} className={ghost ? BTN_GHOST : BTN}>
      {children}
    </Link>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-line bg-card p-8 text-center text-muted">{children}</p>;
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-12 animate-pulse rounded-xl bg-brand-soft" />
      ))}
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return <p className="rounded-xl bg-red-50 px-4 py-3 text-red-700">{message}</p>;
}

export function Badge({ tone = "muted", children }: { tone?: "muted" | "green" | "red" | "amber" | "brand"; children: React.ReactNode }) {
  const cls = {
    muted: "bg-neutral-100 text-neutral-600",
    green: "bg-green-50 text-green-800",
    red: "bg-red-50 text-red-700",
    amber: "bg-amber-50 text-amber-800",
    brand: "bg-brand-soft text-amber-900",
  }[tone];
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-medium ${cls}`}>{children}</span>;
}

export function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "red" | "green" }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4 shadow-sm">
      <div className="text-sm text-muted">{label}</div>
      <div className={`mt-1 text-2xl font-bold tabular-nums ${tone === "red" ? "text-red-600" : tone === "green" ? "text-green-700" : ""}`}>
        {value}
      </div>
    </div>
  );
}

/** Lấy một tham số chuỗi từ searchParams. */
export function param(sp: Record<string, string | string[] | undefined>, key: string): string {
  const v = sp[key];
  return typeof v === "string" ? v : "";
}

// Nút "?" mở hộp hướng dẫn. Dùng popover của trình duyệt: bấm ra ngoài hoặc Esc để đóng, chạy cả trên điện thoại.
export function HelpButton({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <button
        type="button"
        popoverTarget="page-help"
        aria-label={`Hướng dẫn: ${title}`}
        title="Hướng dẫn"
        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-card text-base font-bold text-muted hover:bg-brand-soft hover:text-foreground"
      >
        ?
      </button>
      <div
        id="page-help"
        popover="auto"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-line bg-card p-5 text-base font-normal text-foreground shadow-xl backdrop:bg-black/20"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-lg font-bold">Hướng dẫn: {title}</p>
          <button
            type="button"
            popoverTarget="page-help"
            popoverTargetAction="hide"
            aria-label="Đóng hướng dẫn"
            className="h-10 w-10 rounded-xl text-xl hover:bg-brand-soft"
          >
            ✕
          </button>
        </div>
        <div className="leading-relaxed">{children}</div>
      </div>
    </>
  );
}
