import Link from "next/link";
import {
  AddComboItemForm,
  CreateCategoryForm,
  CreateComboForm,
  CreateItemForm,
  CreateModifierForm,
  CreateModifierGroupForm,
  CreateVariantForm,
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
          {menu.items.map((item) => (
            <li key={item.id}>
              {item.name} — {formatPaise(item.base_price_paise)} (GST{" "}
              {formatGstBps(item.gst_rate_bps)}, {item.is_veg ? "Veg" : "Non-Veg"},{" "}
              {item.is_available ? "Available" : "Unavailable"})
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h2>Combos ({menu.combos.length})</h2>
        <ul>
          {menu.combos.map((combo) => (
            <li key={combo.id}>
              {combo.name} — {formatPaise(combo.price_paise)} (GST{" "}
              {formatGstBps(combo.gst_rate_bps)})
            </li>
          ))}
        </ul>
      </div>

      {membership.role === "owner" ? (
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

      <div>
        <h2>Outlet Overrides</h2>
        <ItemOverrideForm outlets={menu.outlets} items={menu.items} />
        <VariantOverrideForm outlets={menu.outlets} variants={menu.variants} />
      </div>
    </section>
  );
}
