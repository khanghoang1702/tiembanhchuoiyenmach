"use client";

import { startTransition, useActionState, useRef, useEffect } from "react";
import type { ActionState } from "@/lib/types";
import { BTN } from "./ui";

/**
 * Gửi form qua Server Action mà KHÔNG để React tự reset form.
 * Mặc định React 19 reset form sau mỗi action: lỗi thì mất chữ đã gõ, lưu xong thì ô quay về giá trị cũ.
 */
export function submitNoReset(dispatch: (fd: FormData) => void, confirmText?: string) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (confirmText && !window.confirm(confirmText)) return;
    const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => dispatch(fd));
  };
}

/** Form gọi Server Action, hiện lỗi trả về và trạng thái đang gửi. `resetOnOk`: xóa ô sau khi thêm thành công. */
export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Đang lưu...",
  buttonClass = BTN,
  confirmText,
  className = "flex flex-col gap-4",
  resetOnOk = false,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  children?: React.ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  buttonClass?: string;
  confirmText?: string;
  className?: string;
  resetOnOk?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnOk && state?.ok) ref.current?.reset();
  }, [resetOnOk, state]);
  return (
    <form ref={ref} onSubmit={submitNoReset(formAction, confirmText)} className={className}>
      {children}
      {state?.error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-red-700">{state.error}</p>}
      {state?.ok && <p className="rounded-2xl bg-green-50 px-4 py-3 text-green-800">{state.ok}</p>}
      <button disabled={pending} className={buttonClass}>
        {pending ? pendingLabel : submitLabel}
      </button>
    </form>
  );
}
