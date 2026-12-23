import "server-only";
import { createSupabaseServerClient } from "@/shared/supabase/server";

export async function getAdminMenuData() {
  const supabase = await createSupabaseServerClient();

  const [
    categoriesRes,
    itemsRes,
    variantsRes,
    groupsRes,
    modifiersRes,
    itemGroupsRes,
    combosRes,
    comboItemsRes,
    outletsRes,
    itemOverridesRes,
    variantOverridesRes,
  ] = await Promise.all([
    supabase.from("menu_categories").select("id, name, sort_order").order("sort_order"),
    supabase
      .from("menu_items")
      .select("id, category_id, name, description, base_price_paise, gst_rate_bps, is_veg, is_available")
      .order("name"),
    supabase.from("menu_variants").select("id, item_id, name, price_paise, sort_order").order("sort_order"),
    supabase.from("modifier_groups").select("id, name, min_select, max_select").order("name"),
    supabase.from("modifiers").select("id, group_id, name, price_delta_paise, is_available").order("name"),
    supabase.from("item_modifier_groups").select("item_id, group_id"),
    supabase.from("combos").select("id, name, price_paise, gst_rate_bps, is_veg, is_available").order("name"),
    supabase.from("combo_items").select("combo_id, item_id, variant_id, quantity"),
    supabase.from("outlets").select("id, name").order("name"),
    supabase.from("outlet_item_overrides").select("outlet_id, item_id, price_paise, is_available"),
    supabase.from("outlet_variant_overrides").select("outlet_id, variant_id, price_paise"),
  ]);

  return {
    categories: categoriesRes.data ?? [],
    items: itemsRes.data ?? [],
    variants: variantsRes.data ?? [],
    modifierGroups: groupsRes.data ?? [],
    modifiers: modifiersRes.data ?? [],
    itemModifierGroups: itemGroupsRes.data ?? [],
    combos: combosRes.data ?? [],
    comboItems: comboItemsRes.data ?? [],
    outlets: outletsRes.data ?? [],
    itemOverrides: itemOverridesRes.data ?? [],
    variantOverrides: variantOverridesRes.data ?? [],
  };
}
