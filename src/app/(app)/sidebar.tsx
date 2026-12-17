"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { logout } from "../login/actions";

const GROUPS = [
  [
    { href: "/", icon: "🏠", label: "Hôm nay" },
    { href: "/sell", icon: "🛍️", label: "Bán" },
    { href: "/orders", icon: "🧾", label: "Đơn" },
    { href: "/stock", icon: "📦", label: "Kho" },
  ],
  [
    { href: "/purchases", icon: "🛒", label: "Đi chợ" },
    { href: "/ingredients", icon: "🥚", label: "Nguyên liệu" },
    { href: "/recipes", icon: "📋", label: "Công thức" },
    { href: "/equipment", icon: "🔧", label: "Thiết bị" },
  ],
  [
    { href: "/payments", icon: "💳", label: "Thanh toán" },
    { href: "/settings", icon: "⚙️", label: "Cài đặt" },
  ],
];

function NavLinks({ pathname, onNavigate }: { pathname: string | null; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 py-4">
      {GROUPS.map((g, i) => (
        <ul key={i} className="flex flex-col gap-1">
          {g.map((n) => {
            const active = pathname !== null && (n.href === "/" ? pathname === "/" : pathname.startsWith(n.href));
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-12 items-center gap-3 rounded-xl px-3 text-base font-medium ${
                    active ? "bg-brand text-brand-ink" : "text-foreground hover:bg-brand-soft"
                  }`}
                >
                  <span className="text-xl">{n.icon}</span>
                  {n.label}
                </Link>
              </li>
            );
          })}
        </ul>
      ))}
    </nav>
  );
}

function Brand() {
  return <Link href="/" className="text-xl font-bold">🍌 Tiệm bánh</Link>;
}

function LogoutButton() {
  return (
    <form action={logout} className="border-t border-line p-3">
      <button className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-base text-muted hover:bg-brand-soft">
        <span className="text-xl">↩</span> Đăng xuất
      </button>
    </form>
  );
}

/** Menu trái: cố định trên màn rộng; trên điện thoại là thanh trên + ngăn kéo trượt từ trái. */
export function Sidebar({ pathname }: { pathname: string | null }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r border-line bg-card md:flex">
        <div className="flex h-16 items-center px-5"><Brand /></div>
        <NavLinks pathname={pathname} />
        <LogoutButton />
      </aside>

      <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-card/95 px-3 pt-[env(safe-area-inset-top)] backdrop-blur md:hidden">
        <button
          onClick={() => setOpen(true)}
          aria-label="Mở menu"
          className="flex h-12 w-12 items-center justify-center rounded-xl active:bg-brand-soft"
        >
          <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <Brand />
      </header>

      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 animate-fade-in bg-black/30" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 animate-slide-in-left flex-col bg-card pt-[env(safe-area-inset-top)] shadow-2xl">
            <div className="flex h-16 items-center justify-between px-5">
              <Brand />
              <button onClick={() => setOpen(false)} aria-label="Đóng menu" className="h-12 w-12 rounded-xl text-2xl active:bg-brand-soft">✕</button>
            </div>
            <NavLinks pathname={pathname} onNavigate={() => setOpen(false)} />
            <LogoutButton />
          </aside>
        </div>
      )}
    </>
  );
}

export function SidebarLive() {
  return <Sidebar pathname={usePathname()} />;
}
