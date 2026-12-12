"use client";

import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { BTN, BTN_GHOST } from "@/components/ui";
import { formatDateTimeVN, formatVnd } from "@/lib/format";

export type LinkView = {
  order_code: number;
  amount: number;
  description: string;
  qr_code: string;
  checkout_url: string;
  expires_at: string | null;
  account_number: string | null;
  account_name: string | null;
  bin: string | null;
};

const BANKS: Record<string, string> = {
  "970448": "OCB", "970436": "Vietcombank", "970415": "VietinBank", "970418": "BIDV", "970405": "Agribank",
  "970422": "MB", "970407": "Techcombank", "970416": "ACB", "970432": "VPBank", "970423": "TPBank",
  "970403": "Sacombank", "970437": "HDBank", "970441": "VIB", "970443": "SHB", "970454": "Viet Capital",
};

/** Vẽ ảnh gửi khách: tên tiệm, mã QR, số tiền, nội dung, hạn dùng. */
async function renderCard(link: LinkView, orderNo: number): Promise<HTMLCanvasElement> {
  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, link.qr_code, { width: 520, margin: 1, errorCorrectionLevel: "M" });
  const W = 600, H = 860;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#d97706";
  g.fillRect(0, 0, W, 96);
  g.fillStyle = "#ffffff";
  g.textAlign = "center";
  g.font = "bold 40px system-ui, sans-serif";
  g.fillText(`Tiệm bánh · Đơn #${orderNo}`, W / 2, 62);
  g.drawImage(qr, (W - 520) / 2, 120);
  g.fillStyle = "#1c1917";
  g.font = "bold 56px system-ui, sans-serif";
  g.fillText(formatVnd(link.amount), W / 2, 712);
  g.font = "28px system-ui, sans-serif";
  g.fillStyle = "#57534e";
  const bank = link.bin ? BANKS[link.bin] ?? "" : "";
  g.fillText(`${bank ? bank + " · " : ""}Nội dung: ${link.description}`, W / 2, 762);
  if (link.expires_at) g.fillText(`Dùng trước ${formatDateTimeVN(link.expires_at)}`, W / 2, 806);
  return c;
}

const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("Không tạo được ảnh"))), "image/png"));

export function PaymentPanel({ link, orderNo }: { link: LinkView; orderNo: number }) {
  const router = useRouter();
  const [img, setImg] = useState<string>("");
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [msg, setMsg] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const expiresMs = link.expires_at ? new Date(link.expires_at).getTime() : null;
  const expired = expiresMs !== null && now >= expiresMs;

  useEffect(() => {
    let alive = true;
    renderCard(link, orderNo).then((c) => {
      if (!alive) return;
      setCanvas(c);
      setImg(c.toDataURL("image/png"));
    });
    return () => { alive = false; };
  }, [link, orderNo]);

  // Đồng hồ hạn dùng + hỏi lại server mỗi 10 giây (dự phòng khi Realtime rớt).
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    const r = setInterval(() => router.refresh(), 10_000);
    return () => { clearInterval(t); clearInterval(r); };
  }, [router]);

  const flash = (s: string) => { setMsg(s); setTimeout(() => setMsg(""), 3000); };
  const fileName = `QR-don-${orderNo}.png`;

  const copyImage = async () => {
    if (!canvas) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": toBlob(canvas) })]);
      flash("Đã copy ảnh QR. Dán vào Zalo/Messenger để gửi khách.");
    } catch {
      flash("Máy này không cho copy ảnh. Dùng “Gửi” hoặc “Tải ảnh”.");
    }
  };
  const share = async () => {
    if (!canvas) return;
    const file = new File([await toBlob(canvas)], fileName, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: `Thanh toán đơn #${orderNo}` }); } catch { /* người dùng đóng */ }
    } else {
      flash("Máy này không hỗ trợ chia sẻ ảnh. Dùng “Tải ảnh”.");
    }
  };
  const copyText = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); flash(done); } catch { flash("Không copy được."); }
  };
  const bank = link.bin ? BANKS[link.bin] ?? link.bin : "";
  const transferText = [
    `Đơn #${orderNo}: ${formatVnd(link.amount)}`,
    link.account_number && `STK: ${link.account_number}${bank ? ` (${bank})` : ""}`,
    link.account_name && `Chủ TK: ${link.account_name}`,
    `Nội dung: ${link.description}`,
    `Hoặc trả qua link: ${link.checkout_url}`,
  ].filter(Boolean).join("\n");

  const left = expiresMs !== null ? Math.max(0, expiresMs - now) : null;
  const leftText = left === null ? "" : left > 3_600_000 ? `còn ${Math.floor(left / 3_600_000)} giờ ${Math.floor((left % 3_600_000) / 60_000)} phút` : `còn ${Math.floor(left / 60_000)} phút ${Math.floor((left % 60_000) / 1000)} giây`;

  return (
    <div className="flex flex-col gap-3" data-testid="payment-panel">
      <div className="relative mx-auto w-full max-w-xs overflow-hidden rounded-2xl border border-line bg-white">
        {img ? <img src={img} alt={`Mã QR thanh toán đơn #${orderNo}`} className="block w-full" /> : <div className="aspect-[600/860] animate-pulse bg-brand-soft" />}
        {expired && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/85 text-xl font-bold text-red-700">Mã đã hết hạn</div>
        )}
      </div>
      {link.expires_at && (
        <p className={`text-center text-sm ${expired ? "text-red-700" : "text-muted"}`}>
          {expired ? "Hết hạn" : "Hạn dùng"} {formatDateTimeVN(link.expires_at)}{!expired && leftText ? ` (${leftText})` : ""}
        </p>
      )}
      {!expired && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={copyImage} className={BTN}>Copy ảnh QR</button>
            <button type="button" onClick={share} className={BTN_GHOST}>Gửi…</button>
            <a href={img || undefined} download={fileName} className={BTN_GHOST}>Tải ảnh</a>
            <button type="button" onClick={() => copyText(link.checkout_url, "Đã copy link thanh toán.")} className={BTN_GHOST}>Copy link</button>
          </div>
          <button type="button" onClick={() => copyText(transferText, "Đã copy thông tin chuyển khoản.")} className={`${BTN_GHOST} text-base`}>
            Copy thông tin chuyển khoản (STK, nội dung)
          </button>
        </>
      )}
      {msg && <p role="status" className="rounded-xl bg-green-50 px-3 py-2 text-center text-green-800">{msg}</p>}
      <p className="text-center text-sm text-muted">Khách chuyển xong, app tự báo và cộng tiền vào đơn.</p>
    </div>
  );
}
