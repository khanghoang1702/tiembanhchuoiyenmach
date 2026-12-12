"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

/** Bảng chi tiết trượt từ phải. Đóng = về closeHref (trang danh sách, bỏ tham số). */
export function Drawer({ title, closeHref, children }: { title: string; closeHref: string; children: React.ReactNode }) {
  const router = useRouter();
  const [closing, setClosing] = useState(false);

  const close = useCallback(() => {
    setClosing(true);
    setTimeout(() => router.push(closeHref, { scroll: false }), 170);
  }, [router, closeHref]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [close]);

  return (
    <div className="fixed inset-0 z-50">
      <div onClick={close} className={`absolute inset-0 bg-black/30 ${closing ? "animate-fade-out" : "animate-fade-in"}`} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`absolute inset-y-0 right-0 flex w-full max-w-xl flex-col bg-background shadow-2xl ${
          closing ? "animate-slide-out" : "animate-slide-in"
        }`}
      >
        <header className="flex min-h-16 items-center gap-2 border-b border-line bg-card px-5 pt-[env(safe-area-inset-top)]">
          <h2 className="flex-1 text-xl font-bold">{title}</h2>
          <button onClick={close} aria-label="Đóng" className="h-12 w-12 rounded-xl text-2xl text-muted hover:bg-brand-soft">✕</button>
        </header>
        <div className="flex-1 overflow-y-auto p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">{children}</div>
      </aside>
    </div>
  );
}
