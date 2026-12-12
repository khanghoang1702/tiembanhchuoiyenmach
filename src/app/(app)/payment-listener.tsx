"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatVnd } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";

type Toast = { id: string; orderId: string; text: string };

/** Tiếng "ting" ngắn bằng WebAudio (không cần file âm thanh). */
function ding() {
  try {
    const ctx = new AudioContext();
    [880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.25, ctx.currentTime + i * 0.15);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.15 + 0.4);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.15);
      o.stop(ctx.currentTime + i * 0.15 + 0.4);
    });
  } catch { /* trình duyệt chặn âm thanh khi chưa tương tác */ }
}

/**
 * Nghe Realtime bảng payments (RLS: chỉ admin nhận được). Có tiền chuyển khoản vào:
 * hiện thông báo trong app, kêu "ting", thông báo hệ thống nếu đã cho phép, và tải lại dữ liệu trang.
 */
export function PaymentListener() {
  const router = useRouter();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const routerRef = useRef(router);
  useEffect(() => { routerRef.current = router; }, [router]);

  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let stopped = false;
    // Realtime áp RLS theo JWT của người nghe: phải gắn token đăng nhập TRƯỚC khi join kênh,
    // nếu không kênh join bằng anon key và không nhận được sự kiện nào.
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (stopped || !data.session) return;
      await supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
      .channel("payments-feed")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "payments", filter: "method=eq.bank" }, async (payload) => {
        const p = payload.new as { id: string; order_id: string; amount: number };
        const { data: o } = await supabase.from("orders").select("code, pay_status, subtotal, ship_fee, paid_amount").eq("id", p.order_id).maybeSingle();
        const left = o ? Number(o.subtotal) + Number(o.ship_fee) - Number(o.paid_amount) : 0;
        const text = `Đơn #${o?.code ?? "?"} đã nhận ${formatVnd(p.amount)}${o?.pay_status === "paid" ? " · đủ tiền" : left > 0 ? ` · còn thiếu ${formatVnd(left)}` : ""}`;
        setToasts((ts) => [...ts, { id: p.id, orderId: p.order_id, text }]);
        setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== p.id)), 12_000);
        ding();
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification("💰 Đã nhận chuyển khoản", { body: text, tag: p.id });
        }
        routerRef.current.refresh();
      })
      .subscribe();
    })();
    return () => {
      stopped = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, []);

  if (!toasts.length) return null;
  return (
    <div className="fixed inset-x-3 top-3 z-[60] flex flex-col items-end gap-2 md:left-auto md:right-6 md:top-6" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} role="alert" className="flex w-full max-w-sm animate-slide-in items-center gap-3 rounded-2xl border border-green-200 bg-green-50 p-4 shadow-xl">
          <span className="text-3xl">💰</span>
          <Link href={`/orders?id=${t.orderId}`} scroll={false} className="flex-1 font-semibold text-green-900"
            onClick={() => setToasts((ts) => ts.filter((x) => x.id !== t.id))}>
            {t.text}
          </Link>
          <button aria-label="Ẩn thông báo" onClick={() => setToasts((ts) => ts.filter((x) => x.id !== t.id))} className="h-10 w-10 rounded-xl text-xl text-green-900 hover:bg-green-100">✕</button>
        </div>
      ))}
    </div>
  );
}

/** Nút xin quyền thông báo hệ thống (hiện cả khi app chạy nền ở tab khác). */
export function EnableNotifications() {
  const [perm, setPerm] = useState<string>("loading");
  useEffect(() => {
    const read = () => setPerm("Notification" in window ? Notification.permission : "unsupported");
    read();
  }, []);
  if (perm === "loading") return null;
  if (perm === "unsupported") return <p className="text-sm text-muted">Trình duyệt này không hỗ trợ thông báo hệ thống. Vẫn có thông báo trong app.</p>;
  if (perm === "granted") return <p className="text-sm text-green-800">Đã bật thông báo hệ thống trên máy này.</p>;
  if (perm === "denied") return <p className="text-sm text-red-700">Thông báo đang bị chặn. Mở cài đặt trang web của trình duyệt để cho phép.</p>;
  return (
    <button type="button" onClick={async () => setPerm(await Notification.requestPermission())}
      className="min-h-12 rounded-xl border border-line bg-card px-4 font-semibold hover:bg-brand-soft">
      🔔 Bật thông báo trên máy này
    </button>
  );
}
