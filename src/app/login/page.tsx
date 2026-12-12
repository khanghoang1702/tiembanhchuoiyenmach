"use client";

import { submitNoReset } from "@/components/action-form";
import { useActionState } from "react";
import { login } from "./actions";

const INPUT =
  "min-h-14 rounded-2xl border border-line bg-card px-4 text-lg outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center gap-6 px-6">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="text-6xl">🍌</span>
        <h1 className="text-3xl font-bold">Tiệm bánh</h1>
        <p className="text-muted">Đăng nhập để quản lý</p>
      </div>
      <form onSubmit={submitNoReset(action)} className="flex flex-col gap-4">
        <input name="email" type="email" placeholder="Email" autoComplete="username" required defaultValue={state?.email} className={INPUT} />
        <input name="password" type="password" placeholder="Mật khẩu" autoComplete="current-password" required className={INPUT} />
        {state?.error && <p className="rounded-xl bg-red-50 px-4 py-3 text-red-700">{state.error}</p>}
        <button
          disabled={pending}
          className="min-h-14 rounded-2xl bg-brand text-lg font-semibold text-brand-ink active:opacity-80 disabled:opacity-60"
        >
          {pending ? "Đang đăng nhập..." : "Đăng nhập"}
        </button>
      </form>
    </main>
  );
}
