import Link from "next/link";
import {
  AssignItemStationForm,
  CreateStationForm,
  RenameStationForm,
} from "@/features/admin/kitchen-forms";
import { requireRouteAccess } from "@/shared/auth/session";
import { createSupabaseServerClient } from "@/shared/supabase/server";

export default async function AdminKitchenPage() {
  const membership = await requireRouteAccess("/admin");
  const supabase = await createSupabaseServerClient();

  const [outletsRes, stationsRes, itemsRes, assignmentsRes] = await Promise.all([
    supabase.from("outlets").select("id, name").order("name"),
    supabase
      .from("kitchen_stations")
      .select("id, outlet_id, name, is_default")
      .order("name"),
    supabase.from("menu_items").select("id, name").order("name"),
    supabase
      .from("item_station_assignments")
      .select("outlet_id, item_id, station_id"),
  ]);

  const allOutlets = outletsRes.data ?? [];
  const outlets =
    membership.role === "owner"
      ? allOutlets
      : allOutlets.filter((o) => o.id === membership.outletId);
  const stations = stationsRes.data ?? [];
  const items = itemsRes.data ?? [];
  const assignments = assignmentsRes.data ?? [];

  return (
    <section>
      <p>
        <Link href="/admin">Back to Admin</Link>
      </p>
      <h1>Kitchen Stations</h1>

      <CreateStationForm outlets={outlets} />

      {outlets.map((outlet) => {
        const outletStations = stations.filter((s) => s.outlet_id === outlet.id);
        const outletAssignments = assignments.filter(
          (a) => a.outlet_id === outlet.id
        );

        return (
          <div key={outlet.id}>
            <h2>{outlet.name}</h2>
            <ul>
              {outletStations.map((st) => (
                <li key={st.id}>
                  <RenameStationForm station={st} />
                </li>
              ))}
            </ul>

            <AssignItemStationForm
              outletId={outlet.id}
              items={items}
              stations={outletStations}
            />

            <ul>
              {outletAssignments.map((a) => {
                const itemName =
                  items.find((i) => i.id === a.item_id)?.name ?? a.item_id;
                const stationName =
                  outletStations.find((s) => s.id === a.station_id)?.name ??
                  a.station_id;
                return (
                  <li key={`${a.outlet_id}-${a.item_id}`}>
                    {itemName} → {stationName}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
