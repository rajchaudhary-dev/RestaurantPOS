import Link from "next/link";
import { KitchenDisplay } from "@/features/kitchen/kitchen-display";
import {
  getKitchenDisplayData,
  getKitchenOutlets,
} from "@/features/kitchen/kitchen-repository";
import { requireRouteAccess } from "@/shared/auth/session";

export default async function KitchenPage({
  searchParams,
}: {
  searchParams: Promise<{ outletId?: string }>;
}) {
  const membership = await requireRouteAccess("/kitchen");
  const params = await searchParams;
  const outlets = await getKitchenOutlets();

  const activeOutletId =
    membership.role === "owner"
      ? outlets.find((o) => o.id === params.outletId)?.id ??
        outlets[0]?.id ??
        null
      : membership.outletId;

  const activeOutletName =
    outlets.find((o) => o.id === activeOutletId)?.name ?? null;

  const data = await getKitchenDisplayData(activeOutletId);

  return (
    <section>
      <div
        className="rp-label-row"
        style={{ marginBottom: 14, flexWrap: "wrap", gap: 10 }}
      >
        <div>
          <h1 className="rp-h1">Live Kitchen Tickets</h1>
          {activeOutletName ? (
            <span className="rp-muted">{activeOutletName}</span>
          ) : null}
        </div>

        {membership.role === "owner" && outlets.length > 1 ? (
          <nav aria-label="Switch outlet" className="rp-tabs">
            {outlets.map((o) => (
              <Link
                key={o.id}
                href={`/kitchen?outletId=${o.id}`}
                className={`rp-tab ${
                  o.id === activeOutletId ? "rp-tab-active" : ""
                }`}
              >
                {o.name}
              </Link>
            ))}
          </nav>
        ) : null}
      </div>

      {activeOutletId ? (
        <KitchenDisplay
          outletId={activeOutletId}
          role={membership.role}
          stations={data.stations}
          kots={data.kots}
          kotLines={data.kotLines}
          tables={data.tables}
          orders={data.orders}
        />
      ) : (
        <div className="rp-card">
          <p style={{ margin: 0 }}>No outlet assigned.</p>
        </div>
      )}
    </section>
  );
}
