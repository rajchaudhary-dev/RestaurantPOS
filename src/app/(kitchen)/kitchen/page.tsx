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

  const data = await getKitchenDisplayData(activeOutletId);

  return (
    <section>
      <h1>Kitchen Display</h1>

      {membership.role === "owner" && outlets.length > 1 ? (
        <nav>
          <span>Outlet: </span>
          {outlets.map((o) => (
            <Link key={o.id} href={`/kitchen?outletId=${o.id}`}>
              {o.id === activeOutletId ? <strong>[{o.name}]</strong> : o.name}{" "}
            </Link>
          ))}
        </nav>
      ) : null}

      {activeOutletId ? (
        <KitchenDisplay
          outletId={activeOutletId}
          stations={data.stations}
          kots={data.kots}
          kotLines={data.kotLines}
          tables={data.tables}
          orders={data.orders ?? []}
        />
      ) : (
        <p>No outlet assigned.</p>
      )}
    </section>
  );
}
