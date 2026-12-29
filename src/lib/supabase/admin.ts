import "server-only";
import { createClient } from "@supabase/supabase-js";

// Bỏ qua RLS. Chỉ dùng trong Route Handler của webhook, không bao giờ import vào code trình duyệt.
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Chưa cấu hình SUPABASE_SERVICE_ROLE_KEY trên server.");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
