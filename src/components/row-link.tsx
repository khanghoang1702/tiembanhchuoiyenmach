"use client";

import { useRouter } from "next/navigation";

/** Dòng bảng bấm được: mở trang chi tiết (thường là ?id=... để hiện bảng trượt). */
export function RowLink({ href, active, children }: { href: string; active?: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const go = () => router.push(href, { scroll: false });
  return (
    <tr
      tabIndex={0}
      onClick={go}
      onKeyDown={(e) => e.key === "Enter" && go()}
      onMouseEnter={() => router.prefetch(href)}
      className={`cursor-pointer outline-none focus-visible:bg-brand-soft ${active ? "bg-brand-soft" : "hover:bg-brand-soft/60"}`}
    >
      {children}
    </tr>
  );
}
