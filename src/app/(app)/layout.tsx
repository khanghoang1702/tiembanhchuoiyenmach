import { Suspense } from "react";
import { PaymentListener } from "./payment-listener";
import { Sidebar, SidebarLive } from "./sidebar";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <Suspense fallback={<Sidebar pathname={null} />}>
        <SidebarLive />
      </Suspense>
      <PaymentListener />
      <main className="px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-5 md:ml-60 md:px-8 md:pt-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
