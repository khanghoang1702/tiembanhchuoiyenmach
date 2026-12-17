import type { createClient } from "@/lib/supabase/server";
import { todayVN } from "@/lib/format";

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * Khấu hao thiết bị mỗi ổ hôm nay, làm tròn tới đồng như confirm_order.
 * null = có thiết bị mà chưa đặt số ổ dự kiến mỗi tháng (đơn sẽ bị chặn).
 */
export async function depreciationPerLoaf(supabase: Client): Promise<number | null> {
  const { data, error } = await supabase.rpc("depreciation_per_loaf", { p_day: todayVN() });
  if (error || data === null || data === undefined) return null;
  return Math.round(Number(data));
}
