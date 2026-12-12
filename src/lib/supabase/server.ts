import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";

/**
 * Dữ liệu DB luôn đọc mới mỗi request. `connection()` báo cho Next (partialPrefetching) không đưa
 * phần này vào prefetch, nên đọc giờ hiện tại sau đó (todayVN, supabase-js kiểm hạn phiên) là hợp lệ.
 */
export async function createClient() {
  await connection();
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Gọi từ Server Component: bỏ qua, proxy sẽ làm mới phiên.
          }
        },
      },
    },
  );
}
