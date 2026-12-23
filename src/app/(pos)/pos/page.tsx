import { getPosReadOnlyMenu } from "@/features/pos/menu-repository";
import { requireRouteAccess } from "@/shared/auth/session";
import { formatGstBps, formatPaise } from "@/shared/menu/schemas";

export default async function PosPage() {
  const membership = await requireRouteAccess("/pos");
  const menu = await getPosReadOnlyMenu(membership.outletId);

  return (
    <section>
      <h1>POS — Menu (Read-Only)</h1>

      {menu.categories.map((category) => {
        const categoryItems = menu.items.filter(
          (item) => item.category_id === category.id
        );
        return (
          <div key={category.id}>
            <h2>{category.name}</h2>
            <ul>
              {categoryItems.map((item) => (
                <li key={item.id}>
                  <strong>{item.name}</strong> ({item.is_veg ? "Veg" : "Non-Veg"}) —{" "}
                  {formatPaise(item.effectivePricePaise)} + GST{" "}
                  {formatGstBps(item.gst_rate_bps)} [
                  {item.isAvailable ? "Available" : "Unavailable"}]
                  {item.variants.length > 0 ? (
                    <ul>
                      {item.variants.map((v) => (
                        <li key={v.id}>
                          {v.name}: {formatPaise(v.effectivePricePaise)}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {item.modifierGroups.length > 0 ? (
                    <ul>
                      {item.modifierGroups.map((g) => (
                        <li key={g.id}>
                          {g.name} (select {g.min_select}–{g.max_select}):{" "}
                          {g.modifiers
                            .map((m) => `${m.name} (+${formatPaise(m.price_delta_paise)})`)
                            .join(", ")}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      <div>
        <h2>Combos</h2>
        <ul>
          {menu.combos.map((combo) => (
            <li key={combo.id}>
              <strong>{combo.name}</strong> ({combo.is_veg ? "Veg" : "Non-Veg"}) —{" "}
              {formatPaise(combo.price_paise)} + GST {formatGstBps(combo.gst_rate_bps)} [
              {combo.isAvailable ? "Available" : "Unavailable"}]
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
