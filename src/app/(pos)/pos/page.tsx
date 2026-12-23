import Link from "next/link";
import { getPosReadOnlyMenu } from "@/features/pos/menu-repository";
import {
  getPosOutlets,
  getPosWorkspaceData,
} from "@/features/pos/pos-repository";
import { PosWorkspace } from "@/features/pos/pos-workspace";
import { requireRouteAccess } from "@/shared/auth/session";
import { formatGstBps, formatPaise } from "@/shared/menu/schemas";

export default async function PosPage({
  searchParams,
}: {
  searchParams: Promise<{ outletId?: string }>;
}) {
  const membership = await requireRouteAccess("/pos");
  const params = await searchParams;
  const outlets = await getPosOutlets();

  const activeOutletId =
    membership.role === "owner"
      ? outlets.find((o) => o.id === params.outletId)?.id ??
        outlets[0]?.id ??
        null
      : membership.outletId;

  const [menu, workspace] = await Promise.all([
    getPosReadOnlyMenu(activeOutletId),
    getPosWorkspaceData(activeOutletId),
  ]);

  return (
    <section>
      <h1>POS</h1>

      {membership.role === "owner" && outlets.length > 1 ? (
        <nav>
          <span>Outlet: </span>
          {outlets.map((o) => (
            <Link key={o.id} href={`/pos?outletId=${o.id}`}>
              {o.id === activeOutletId ? <strong>[{o.name}]</strong> : o.name}{" "}
            </Link>
          ))}
        </nav>
      ) : null}

      {activeOutletId ? (
        <PosWorkspace
          outletId={activeOutletId}
          role={membership.role}
          tables={workspace.tables}
          orders={workspace.orders}
          orderLines={workspace.orderLines}
          bills={workspace.bills}
          payments={workspace.payments}
          items={menu.items}
          combos={menu.combos}
        />
      ) : (
        <p>No outlet assigned.</p>
      )}

      <div>
        <h2>Menu (Read-Only)</h2>
        {menu.categories.map((category) => {
          const categoryItems = menu.items.filter(
            (item) => item.category_id === category.id
          );
          return (
            <div key={category.id}>
              <h3>{category.name}</h3>
              <ul>
                {categoryItems.map((item) => (
                  <li key={item.id}>
                    <strong>{item.name}</strong> ({item.is_veg ? "Veg" : "Non-Veg"}) —{" "}
                    {formatPaise(item.effectivePricePaise)} + GST{" "}
                    {formatGstBps(item.gst_rate_bps)} [
                    {item.isAvailable ? "Available" : "Unavailable"}]
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
