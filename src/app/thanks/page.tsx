import { Suspense } from "react";

async function Message({ searchParams }: { searchParams: PageProps<"/thanks">["searchParams"] }) {
  const sp = await searchParams;
  const cancelled = sp.cancel === "1" || sp.cancel === "true";
  return cancelled ? (
    <>
      <h1 className="text-3xl font-bold">Chưa thanh toán</h1>
      <p className="text-lg text-muted">Bạn đã hủy thanh toán. Cần hỗ trợ thì nhắn tiệm nhé.</p>
    </>
  ) : (
    <>
      <h1 className="text-3xl font-bold">Cảm ơn bạn!</h1>
      <p className="text-lg text-muted">Tiệm sẽ xác nhận ngay khi nhận được tiền.</p>
    </>
  );
}

/** Trang công khai payOS chuyển khách về sau khi trả tiền (returnUrl/cancelUrl). */
export default function ThanksPage({ searchParams }: PageProps<"/thanks">) {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="text-6xl">🍌</span>
      <Suspense>
        <Message searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
