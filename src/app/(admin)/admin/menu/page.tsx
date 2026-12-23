import Link from "next/link";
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
  const itemById = new Map(menu.items.map((i) => [i.id, i]));
  const variantById = new Map(menu.variants.map((v) => [v.id, v]));
  const groupById = new Map(menu.modifierGroups.map((g) => [g.id, g]));

  return (
    <section>
      <p>
        <Link href="/admin">Back to Admin</Link>
      </p>
      <h1>Menu Management</h1>

      <div>
        <h2>Categories ({menu.categories.length})</h2>
        <ul>
          {menu.categories.map((cat) => (
            <li key={cat.id}>
              {cat.name} (order: {cat.sort_order})
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h2>Items ({menu.items.length})</h2>
        <ul>
          {menu.items.map((item) => {
            const itemVariants = menu.variants.filter((v) => v.item_id === item.id);
            const linkedGroups = menu.itemModifierGroups
              .filter((l) => l.item_id === item.id)
              .map((l) => groupById.get(l.group_id)?.name)
              .filter((n): n is string => Boolean(n));

            return (
              <li key={item.id}>
                {item.name} — {formatPaise(item.base_price_paise)} (GST{" "}
                {formatGstBps(item.gst_rate_bps)}, {item.is_veg ? "Veg" : "Non-Veg"},{" "}
                {item.is_available ? "Available" : "Unavailable"})
                {linkedGroups.length > 0 ? ` — Modifiers: ${linkedGroups.join(", ")}` : ""}
                {isOwner ? <EditItemForm item={item} /> : null}
                {itemVariants.length > 0 ? (
                  <ul>
                    {itemVariants.map((v) => (
                      <li key={v.id}>
                        {v.name} — {formatPaise(v.price_paise)}
                        {isOwner ? <EditVariantForm variant={v} /> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <h2>Modifier Groups ({menu.modifierGroups.length})</h2>
        <ul>
          {menu.modifierGroups.map((group) => {
            const groupMods = menu.modifiers.filter((m) => m.group_id === group.id);
            return (
              <li key={group.id}>
                <strong>{group.name}</strong> (min {group.min_select}, max {group.max_select})
                <ul>
                  {groupMods.map((mod) => (
                    <li key={mod.id}>
                      {mod.name} (+{formatPaise(mod.price_delta_paise)},{" "}
                      {mod.is_available ? "Available" : "Unavailable"})
                      {isOwner ? <EditModifierForm modifier={mod} /> : null}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <h2>Combos ({menu.combos.length})</h2>
        <ul>
          {menu.combos.map((combo) => {
            const contents = menu.comboItems.filter((ci) => ci.combo_id === combo.id);
            return (
              <li key={combo.id}>
                {combo.name} — {formatPaise(combo.price_paise)} (GST{" "}
                {formatGstBps(combo.gst_rate_bps)})
                {contents.length > 0 ? (
                  <ul>
                    {contents.map((ci) => {
                      const itemName = itemById.get(ci.item_id)?.name ?? ci.item_id;
                      const variantName = ci.variant_id
                        ? variantById.get(ci.variant_id)?.name
                        : null;
                      return (
                        <li key={`${ci.combo_id}-${ci.item_id}-${ci.variant_id ?? "base"}`}>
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
      </div>

      <div>
        <h2>Outlet Overrides</h2>
        <h3>Item Overrides ({visibleItemOverrides.length})</h3>
        <ul>
          {visibleItemOverrides.map((ov) => (
            <li key={`${ov.outlet_id}-${ov.item_id}`}>
              {outletNameById.get(ov.outlet_id) ?? ov.outlet_id} —{" "}
              {itemById.get(ov.item_id)?.name ?? ov.item_id}:{" "}
              {ov.price_paise !== null ? formatPaise(ov.price_paise) : "Base price"},{" "}
              {ov.is_available ? "Available" : "Unavailable"}
            </li>
          ))}
        </ul>

        <h3>Variant Overrides ({visibleVariantOverrides.length})</h3>
        <ul>
          {visibleVariantOverrides.map((ov) => {
            const v = variantById.get(ov.variant_id);
            const itemName = v ? itemById.get(v.item_id)?.name : null;
            return (
              <li key={`${ov.outlet_id}-${ov.variant_id}`}>
                {outletNameById.get(ov.outlet_id) ?? ov.outlet_id} —{" "}
                {itemName ? `${itemName} ` : ""}
                {v?.name ?? ov.variant_id}:{" "}
                {ov.price_paise !== null ? formatPaise(ov.price_paise) : "Base price"}
              </li>
            );
          })}
        </ul>

        <ItemOverrideForm outlets={visibleOutlets} items={menu.items} />
        <VariantOverrideForm outlets={visibleOutlets} variants={menu.variants} />
      </div>

      {isOwner ? (
        <div>
          <h2>Shared Menu (Owner)</h2>
          <CreateCategoryForm />
          <CreateItemForm categories={menu.categories} />
          <CreateVariantForm items={menu.items} />
          <CreateModifierGroupForm />
          <CreateModifierForm groups={menu.modifierGroups} />
          <LinkItemModifierGroupForm items={menu.items} groups={menu.modifierGroups} />
          <CreateComboForm />
          <AddComboItemForm
            combos={menu.combos}
            items={menu.items}
            variants={menu.variants}
          />
        </div>
      ) : null}
    </section>
  );
}
