import { AdminSubNav } from "@/features/admin/admin-subnav";
import { getAdminMenuData } from "@/features/admin/menu-repository";
import { MenuWorkspace } from "@/features/admin/menu-workspace";
import { requireRouteAccess } from "@/shared/auth/session";

export default async function AdminMenuPage() {
  const membership = await requireRouteAccess("/admin");
  const menu = await getAdminMenuData();
  const isOwner = membership.role === "owner";

  const visibleOutlets = isOwner
    ? menu.outlets
    : menu.outlets.filter((o) => o.id === membership.outletId);
  const visibleItemOverrides = isOwner
    ? menu.itemOverrides
    : menu.itemOverrides.filter((o) => o.outlet_id === membership.outletId);
  const visibleVariantOverrides = isOwner
    ? menu.variantOverrides
    : menu.variantOverrides.filter((o) => o.outlet_id === membership.outletId);

  return (
    <section
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr)",
        gap: 16,
        minWidth: 0,
      }}
    >
      <div className="rp-label-row" style={{ flexWrap: "wrap", gap: 12 }}>
        <h1 className="rp-h1">Menu &amp; Outlet Overrides</h1>
        <AdminSubNav active="/admin/menu" />
      </div>

      <MenuWorkspace
        isOwner={isOwner}
        categories={menu.categories}
        items={menu.items}
        variants={menu.variants}
        modifierGroups={menu.modifierGroups}
        modifiers={menu.modifiers}
        itemModifierGroups={menu.itemModifierGroups}
        combos={menu.combos}
        comboItems={menu.comboItems}
        outlets={visibleOutlets}
        itemOverrides={visibleItemOverrides}
        variantOverrides={visibleVariantOverrides}
      />
    </section>
  );
}
