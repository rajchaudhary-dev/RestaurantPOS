import "server-only";
import { createSupabaseServerClient } from "@/shared/supabase/server";

export async function getKitchenOutlets() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("outlets").select("id, name").order("name");
  return data ?? [];
}

export async function getKitchenDisplayData(outletId: string | null) {
  if (!outletId) {
    return { stations: [], kots: [], kotLines: [], tables: [], orders: [] };
  }

  const supabase = await createSupabaseServerClient();
  const [stationsRes, kotsRes, kotLinesRes, tablesRes, ordersRes] =
    await Promise.all([
      supabase
        .from("kitchen_stations")
        .select("id, name, is_default")
        .eq("outlet_id", outletId)
        .order("name"),
      supabase
        .from("kots")
        .select("id, order_id, station_id, kot_number, status, created_at")
        .eq("outlet_id", outletId)
        .in("status", ["new", "preparing", "ready", "cancelled"])
        .order("kot_number", { ascending: true }),
      supabase
        .from("kot_lines")
        .select(
          "id, kot_id, name_snapshot, variant_name_snapshot, modifiers_snapshot, quantity, notes, status, cancel_reason"
        )
        .eq("outlet_id", outletId)
        .order("created_at"),
      supabase
        .from("floor_tables")
        .select("id, name")
        .eq("outlet_id", outletId),
      supabase
        .from("orders")
        .select("id, table_id")
        .eq("outlet_id", outletId)
        .in("status", ["open", "billed", "voided"]),
    ]);

  return {
    stations: stationsRes.data ?? [],
    kots: kotsRes.data ?? [],
    kotLines: kotLinesRes.data ?? [],
    tables: tablesRes.data ?? [],
    orders: ordersRes.data ?? [],
  };
}
