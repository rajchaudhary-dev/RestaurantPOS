import { AdminSubNav } from "@/features/admin/admin-subnav";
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
    <section style={{ display: "grid", gap: 16 }}>
      <div className="rp-label-row" style={{ flexWrap: "wrap", gap: 12 }}>
        <h1 className="rp-h1">Kitchen Routing</h1>
        <AdminSubNav active="/admin/kitchen" />
      </div>

      <div className="rp-admin-grid">
        <div style={{ display: "grid", gap: 16 }}>
          {outlets.length === 0 ? (
            <div className="rp-card">
              <p className="rp-muted" style={{ margin: 0 }}>
                No outlets available.
              </p>
            </div>
          ) : (
            outlets.map((outlet) => {
              const outletStations = stations.filter(
                (s) => s.outlet_id === outlet.id
              );
              const outletAssignments = assignments.filter(
                (a) => a.outlet_id === outlet.id
              );

              return (
                <section
                  key={outlet.id}
                  className="rp-card"
                  style={{ display: "grid", gap: 12 }}
                >
                  <div className="rp-label-row">
                    <h2>{outlet.name}</h2>
                    <span className="rp-muted rp-mono">
                      {outletStations.length} station(s)
                    </span>
                  </div>

                  <div style={{ display: "grid", gap: 8 }}>
                    <h3 className="rp-h2">Outlet Stations</h3>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fill, minmax(220px, 1fr))",
                        gap: 8,
                      }}
                    >
                      {outletStations.map((st) => (
                        <RenameStationForm key={st.id} station={st} />
                      ))}
                    </div>
                  </div>

                  <hr className="rp-divider-dashed" style={{ margin: "2px 0" }} />

                  <div>
                    <h3 className="rp-h2" style={{ marginBottom: 8 }}>
                      Item Station Assignments
                    </h3>
                    <p
                      className="rp-muted"
                      style={{ margin: "0 0 10px", fontSize: 12 }}
                    >
                      Unassigned items route to the outlet default station.
                    </p>
                    <AssignItemStationForm
                      outletId={outlet.id}
                      items={items}
                      stations={outletStations}
                    />
                    {outletAssignments.length === 0 ? (
                      <p className="rp-muted" style={{ margin: 0 }}>
                        No custom item routing configured yet.
                      </p>
                    ) : (
                      <div className="rp-table-wrap">
                        <table className="rp-table">
                          <thead>
                            <tr>
                              <th>Menu Item</th>
                              <th>Assigned Station</th>
                            </tr>
                          </thead>
                          <tbody>
                            {outletAssignments.map((a) => {
                              const itemName =
                                items.find((i) => i.id === a.item_id)?.name ??
                                a.item_id;
                              const stationName =
                                outletStations.find((s) => s.id === a.station_id)
                                  ?.name ?? a.station_id;
                              return (
                                <tr key={`${a.outlet_id}-${a.item_id}`}>
                                  <td>{itemName}</td>
                                  <td>
                                    <span className="rp-badge">
                                      {stationName}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </section>
              );
            })
          )}
        </div>

        <aside>
          <CreateStationForm outlets={outlets} />
        </aside>
      </div>
    </section>
  );
}
