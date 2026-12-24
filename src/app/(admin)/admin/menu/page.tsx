import { AdminSubNav } from "@/features/admin/admin-subnav";
import {
  AddComboItemForm,
  CreateCategoryForm,
  CreateComboForm,
  CreateItemForm,
  CreateModifierForm,
  CreateModifierGroupForm,
  CreateVariantForm,
  EditItemForm,
  EditModifierForm,
  EditVariantForm,
  ItemOverrideForm,
  LinkItemModifierGroupForm,
  VariantOverrideForm,
} from "@/features/admin/menu-forms";
import { getAdminMenuData } from "@/features/admin/menu-repository";
import { requireRouteAccess } from "@/shared/auth/session";
import { formatGstBps, formatPaise } from "@/shared/menu/schemas";
import { VegDot } from "@/shared/ui/veg-dot";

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

  const outletNameById = new Map(menu.outlets.map((o) => [o.id, o.name]));
  const categoryNameById = new Map(menu.categories.map((c) => [c.id, c.name]));
  const itemById = new Map(menu.items.map((i) => [i.id, i]));
  const variantById = new Map(menu.variants.map((v) => [v.id, v]));
  const groupById = new Map(menu.modifierGroups.map((g) => [g.id, g]));

  return (
    <section style={{ display: "grid", gap: 16 }}>
      <div className="rp-label-row" style={{ flexWrap: "wrap", gap: 12 }}>
        <h1 className="rp-h1">Menu &amp; Outlet Overrides</h1>
        <AdminSubNav active="/admin/menu" />
      </div>

      <div className="rp-admin-grid">
        <div style={{ display: "grid", gap: 16 }}>
          {/* Categories */}
          <section className="rp-card">
            <h2 className="rp-h2" style={{ marginBottom: 8 }}>
              Categories ({menu.categories.length})
            </h2>
            {menu.categories.length === 0 ? (
              <p className="rp-muted" style={{ margin: 0 }}>
                No categories yet.
              </p>
            ) : (
              <div className="rp-tabs">
                {menu.categories.map((cat) => (
                  <span key={cat.id} className="rp-badge">
                    {cat.name} (#{cat.sort_order})
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Items + Variants + Linked Modifiers */}
          <section className="rp-card">
            <h2 className="rp-h2" style={{ marginBottom: 10 }}>
              Items ({menu.items.length})
            </h2>
            {menu.items.length === 0 ? (
              <p className="rp-muted" style={{ margin: 0 }}>
                No menu items yet.
              </p>
            ) : (
              <div className="rp-table-wrap">
                <table className="rp-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Category</th>
                      <th>Base Price</th>
                      <th>GST</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {menu.items.map((item) => {
                      const itemVariants = menu.variants.filter(
                        (v) => v.item_id === item.id
                      );
                      const linkedGroups = menu.itemModifierGroups
                        .filter((l) => l.item_id === item.id)
                        .map((l) => groupById.get(l.group_id)?.name)
                        .filter((n): n is string => Boolean(n));

                      return (
                        <tr key={item.id}>
                          <td>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 8,
                              }}
                            >
                              <VegDot isVeg={item.is_veg} />
                              <strong>{item.name}</strong>
                            </div>
                            {linkedGroups.length > 0 ? (
                              <div className="rp-muted" style={{ fontSize: 12 }}>
                                Modifiers: {linkedGroups.join(", ")}
                              </div>
                            ) : null}
                            {isOwner ? <EditItemForm item={item} /> : null}
                            {itemVariants.length > 0 ? (
                              <div
                                style={{
                                  marginTop: 6,
                                  paddingLeft: 10,
                                  borderLeft: "2px solid var(--border)",
                                  display: "grid",
                                  gap: 4,
                                }}
                              >
                                {itemVariants.map((v) => (
                                  <div key={v.id} style={{ fontSize: 12 }}>
                                    <span>
                                      {v.name} —{" "}
                                      <strong className="rp-mono">
                                        {formatPaise(v.price_paise)}
                                      </strong>
                                    </span>
                                    {isOwner ? (
                                      <EditVariantForm variant={v} />
                                    ) : null}
                                  </div>
                                ))}
                              </div>
                            ) : null}
                          </td>
                          <td>
                            {categoryNameById.get(item.category_id) ?? "—"}
                          </td>
                          <td className="rp-mono">
                            {formatPaise(item.base_price_paise)}
                          </td>
                          <td className="rp-mono">
                            {formatGstBps(item.gst_rate_bps)}
                          </td>
                          <td>
                            <span
                              className={`rp-badge ${
                                item.is_available
                                  ? "rp-badge-success"
                                  : "rp-badge-error"
                              }`}
                            >
                              {item.is_available ? "Available" : "86'd"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Modifier Groups & Modifiers */}
          <section className="rp-card">
            <h2 className="rp-h2" style={{ marginBottom: 10 }}>
              Modifier Groups ({menu.modifierGroups.length})
            </h2>
            {menu.modifierGroups.length === 0 ? (
              <p className="rp-muted" style={{ margin: 0 }}>
                No modifier groups yet.
              </p>
            ) : (
              <div style={{ display: "grid", gap: 12 }}>
                {menu.modifierGroups.map((group) => {
                  const groupMods = menu.modifiers.filter(
                    (m) => m.group_id === group.id
                  );
                  return (
                    <div
                      key={group.id}
                      style={{
                        border: "1px solid var(--border)",
                        borderRadius: "var(--radius)",
                        padding: 10,
                      }}
                    >
                      <div className="rp-label-row" style={{ marginBottom: 6 }}>
                        <strong>{group.name}</strong>
                        <span className="rp-muted rp-mono" style={{ fontSize: 12 }}>
                          min {group.min_select} · max {group.max_select}
                        </span>
                      </div>
                      <ul
                        style={{
                          listStyle: "none",
                          padding: 0,
                          margin: 0,
                          display: "grid",
                          gap: 6,
                        }}
                      >
                        {groupMods.map((mod) => (
                          <li key={mod.id} style={{ fontSize: 13 }}>
                            <span>
                              {mod.name} (+
                              <span className="rp-mono">
                                {formatPaise(mod.price_delta_paise)}
                              </span>
                              ) —{" "}
                            </span>
                            <span
                              className={`rp-badge ${
                                mod.is_available
                                  ? "rp-badge-success"
                                  : "rp-badge-error"
                              }`}
                            >
                              {mod.is_available ? "Available" : "86'd"}
                            </span>
                            {isOwner ? (
                              <EditModifierForm modifier={mod} />
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Combos */}
          <section className="rp-card">
            <h2 className="rp-h2" style={{ marginBottom: 10 }}>
              Combos ({menu.combos.length})
            </h2>
            {menu.combos.length === 0 ? (
              <p className="rp-muted" style={{ margin: 0 }}>
                No combos yet.
              </p>
            ) : (
              <ul
                style={{
                  listStyle: "none",
                  padding: 0,
                  margin: 0,
                  display: "grid",
                  gap: 10,
                }}
              >
                {menu.combos.map((combo) => {
                  const contents = menu.comboItems.filter(
                    (ci) => ci.combo_id === combo.id
                  );
                  return (
                    <li
                      key={combo.id}
                      style={{
                        border: "1px solid var(--border)",
                        borderRadius: "var(--radius)",
                        padding: 10,
                      }}
                    >
                      <div className="rp-label-row">
                        <strong>{combo.name}</strong>
                        <span className="rp-mono">
                          {formatPaise(combo.price_paise)} · GST{" "}
                          {formatGstBps(combo.gst_rate_bps)}
                        </span>
                      </div>
                      {contents.length > 0 ? (
                        <ul
                          className="rp-muted"
                          style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 12 }}
                        >
                          {contents.map((ci) => {
                            const itemName =
                              itemById.get(ci.item_id)?.name ?? ci.item_id;
                            const variantName = ci.variant_id
                              ? variantById.get(ci.variant_id)?.name
                              : null;
                            return (
                              <li
                                key={`${ci.combo_id}-${ci.item_id}-${ci.variant_id ?? "base"}`}
                              >
                                {ci.quantity} × {itemName}
                                {variantName ? ` (${variantName})` : ""}
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Outlet Overrides Lists */}
          <section className="rp-card">
            <h2 className="rp-h2" style={{ marginBottom: 10 }}>
              Active Outlet Overrides
            </h2>
            <h3 style={{ fontSize: 13, margin: "0 0 6px" }}>
              Item Overrides ({visibleItemOverrides.length})
            </h3>
            {visibleItemOverrides.length === 0 ? (
              <p className="rp-muted" style={{ margin: "0 0 10px" }}>
                No item overrides set.
              </p>
            ) : (
              <ul style={{ margin: "0 0 12px", paddingLeft: 18, fontSize: 13 }}>
                {visibleItemOverrides.map((ov) => (
                  <li key={`${ov.outlet_id}-${ov.item_id}`}>
                    <strong>
                      {outletNameById.get(ov.outlet_id) ?? ov.outlet_id}
                    </strong>{" "}
                    — {itemById.get(ov.item_id)?.name ?? ov.item_id}:{" "}
                    <span className="rp-mono">
                      {ov.price_paise !== null
                        ? formatPaise(ov.price_paise)
                        : "Base price"}
                    </span>
                    , {ov.is_available ? "Available" : "86'd"}
                  </li>
                ))}
              </ul>
            )}

            <h3 style={{ fontSize: 13, margin: "0 0 6px" }}>
              Variant Overrides ({visibleVariantOverrides.length})
            </h3>
            {visibleVariantOverrides.length === 0 ? (
              <p className="rp-muted" style={{ margin: 0 }}>
                No variant overrides set.
              </p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
                {visibleVariantOverrides.map((ov) => {
                  const v = variantById.get(ov.variant_id);
                  const itemName = v ? itemById.get(v.item_id)?.name : null;
                  return (
                    <li key={`${ov.outlet_id}-${ov.variant_id}`}>
                      <strong>
                        {outletNameById.get(ov.outlet_id) ?? ov.outlet_id}
                      </strong>{" "}
                      — {itemName ? `${itemName} ` : ""}
                      {v?.name ?? ov.variant_id}:{" "}
                      <span className="rp-mono">
                        {ov.price_paise !== null
                          ? formatPaise(ov.price_paise)
                          : "Base price"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Outlet Overrides + Owner Shared Menu Forms */}
        <aside style={{ display: "grid", gap: 14 }}>
          <ItemOverrideForm outlets={visibleOutlets} items={menu.items} />
          <VariantOverrideForm
            outlets={visibleOutlets}
            variants={menu.variants}
          />

          {isOwner ? (
            <>
              <h2 className="rp-h2" style={{ marginTop: 6 }}>
                Shared Menu (Owner)
              </h2>
              <CreateCategoryForm />
              <CreateItemForm categories={menu.categories} />
              <CreateVariantForm items={menu.items} />
              <CreateModifierGroupForm />
              <CreateModifierForm groups={menu.modifierGroups} />
              <LinkItemModifierGroupForm
                items={menu.items}
                groups={menu.modifierGroups}
              />
              <CreateComboForm />
              <AddComboItemForm
                combos={menu.combos}
                items={menu.items}
                variants={menu.variants}
              />
            </>
          ) : null}
        </aside>
      </div>
    </section>
  );
}
