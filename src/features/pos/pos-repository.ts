import "server-only";
import { createSupabaseServerClient } from "@/shared/supabase/server";

export async function getPosOutlets() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("outlets")
    .select("id, name")
    .order("created_at");
  return data ?? [];
}

export async function getPosWorkspaceData(outletId: string | null) {
  if (!outletId) {
    return {
      tables: [],
      orders: [],
      orderLines: [],
      kots: [],
      bills: [],
      payments: [],
    };
  }

  const supabase = await createSupabaseServerClient();
  const [tablesRes, ordersRes, linesRes, kotsRes, billsRes, paymentsRes] =
    await Promise.all([
      supabase
        .from("floor_tables")
        .select("id, name, capacity, status")
        .eq("outlet_id", outletId)
        .order("name"),
      supabase
        .from("orders")
        .select("id, table_id, status, notes, created_at")
        .eq("outlet_id", outletId)
        .in("status", ["open", "billed"])
        .order("created_at", { ascending: false }),
      supabase
        .from("order_lines")
        .select(
          "id, order_id, name_snapshot, variant_name_snapshot, modifiers_snapshot, unit_price_paise, quantity, gst_rate_bps, notes, kot_sent_at, status, cancel_reason"
        )
        .eq("outlet_id", outletId)
        .order("created_at"),
      supabase
        .from("kots")
        .select("id, order_id, kot_number, status")
        .eq("outlet_id", outletId)
        .in("status", ["new", "preparing", "ready"])
        .order("kot_number"),
      supabase
        .from("bills")
        .select(
          "id, order_id, bill_number, subtotal_paise, discount_paise, discount_reason, cgst_paise, sgst_paise, total_paise, status"
        )
        .eq("outlet_id", outletId)
        .in("status", ["unpaid", "partially_paid"])
        .order("bill_number", { ascending: false }),
      supabase
        .from("payments")
        .select("id, bill_id, method, amount_paise, created_at")
        .eq("outlet_id", outletId)
        .order("created_at"),
    ]);

  return {
    tables: tablesRes.data ?? [],
    orders: ordersRes.data ?? [],
    orderLines: linesRes.data ?? [],
    kots: kotsRes.data ?? [],
    bills: billsRes.data ?? [],
    payments: paymentsRes.data ?? [],
  };
}
