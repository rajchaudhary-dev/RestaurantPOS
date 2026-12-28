import Link from "next/link";
import { getPosReadOnlyMenu } from "@/features/pos/menu-repository";
import {
  getPosOutlets,
  getPosWorkspaceData,
} from "@/features/pos/pos-repository";
import { PosWorkspace } from "@/features/pos/pos-workspace";
import { requireRouteAccess } from "@/shared/auth/session";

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

  const activeOutletName =
    outlets.find((o) => o.id === activeOutletId)?.name ?? null;

  const [menu, workspace] = await Promise.all([
    getPosReadOnlyMenu(activeOutletId),
    getPosWorkspaceData(activeOutletId),
  ]);

  return (
    <section>
      <h1 className="rp-sr-only">POS Workspace</h1>

      {membership.role === "owner" && outlets.length > 1 ? (
        <div
          className="rp-label-row"
          style={{ marginBottom: 16, flexWrap: "wrap", gap: 8 }}
        >
          <span className="rp-muted rp-mono">
            Outlet: {activeOutletName ?? "Select outlet"}
          </span>
          <nav aria-label="Switch outlet" className="rp-tabs">
            {outlets.map((o) => (
              <Link
                key={o.id}
                href={`/pos?outletId=${o.id}`}
                className={`rp-tab ${
                  o.id === activeOutletId ? "rp-tab-active" : ""
                }`}
              >
                {o.name}
              </Link>
            ))}
          </nav>
        </div>
      ) : null}

      {activeOutletId ? (
        <PosWorkspace
          outletId={activeOutletId}
          role={membership.role}
          tables={workspace.tables}
          orders={workspace.orders}
          orderLines={workspace.orderLines}
          kots={workspace.kots}
          bills={workspace.bills}
          payments={workspace.payments}
          categories={menu.categories}
          items={menu.items}
          combos={menu.combos}
        />
      ) : (
        <div className="rp-card">
          <p style={{ margin: 0 }}>
            No outlet assigned to your account. Ask an owner to assign an outlet
            in Admin.
          </p>
        </div>
      )}
    </section>
  );
}
