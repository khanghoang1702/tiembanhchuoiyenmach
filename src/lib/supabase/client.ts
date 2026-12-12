import { createBrowserClient } from "@supabase/ssr";

/** Client trình duyệt: chỉ dùng để nghe Realtime (đọc qua RLS). Không ghi bảng tiền/kho từ đây. */
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}
