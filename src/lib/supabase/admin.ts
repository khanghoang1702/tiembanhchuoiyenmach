import "server-only";
import { createClient } from "@supabase/supabase-js";

// Bỏ qua RLS. Chỉ dùng trong Route Handler của webhook, không bao giờ import vào code trình duyệt.
export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
