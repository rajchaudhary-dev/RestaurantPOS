import "server-only";
import { resolveComboAvailability } from "@/shared/menu/combo-availability";
import {
  resolveEffectivePricePaise,
  resolveItemAvailability,
} from "@/shared/menu/price-resolution";
import { createSupabaseServerClient } from "@/shared/supabase/server";

export async function getPosReadOnlyMenu(outletId: string | null) {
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
    outletId
      ? supabase
          .from("outlet_item_overrides")
          .select("item_id, price_paise, is_available")
          .eq("outlet_id", outletId)
      : Promise.resolve({ data: [] as Array<{ item_id: string; price_paise: number | null; is_available: boolean }> }),
    outletId
      ? supabase
          .from("outlet_variant_overrides")
          .select("variant_id, price_paise")
          .eq("outlet_id", outletId)
      : Promise.resolve({ data: [] as Array<{ variant_id: string; price_paise: number | null }> }),
  ]);

  const itemOverrideMap = new Map(
    (itemOverridesRes.data ?? []).map((o) => [o.item_id, o])
  );
  const variantOverrideMap = new Map(
    (variantOverridesRes.data ?? []).map((o) => [o.variant_id, o])
  );

  const items = itemsRes.data ?? [];
  const variants = variantsRes.data ?? [];
  const groups = groupsRes.data ?? [];
  const modifiers = modifiersRes.data ?? [];
  const itemGroups = itemGroupsRes.data ?? [];

  const resolvedItems = items.map((item) => {
    const itemOv = itemOverrideMap.get(item.id);
    const itemVariants = variants
      .filter((v) => v.item_id === item.id)
      .map((v) => ({
        ...v,
        effectivePricePaise: resolveEffectivePricePaise({
          itemBasePricePaise: item.base_price_paise,
          variantPricePaise: v.price_paise,
          variantOverridePricePaise: variantOverrideMap.get(v.id)?.price_paise,
        }),
      }));

    const effectivePricePaise =
      itemVariants.length > 0
        ? itemVariants[0]!.effectivePricePaise
        : resolveEffectivePricePaise({
            itemBasePricePaise: item.base_price_paise,
            itemOverridePricePaise: itemOv?.price_paise,
          });

    const isAvailable = resolveItemAvailability({
      baseAvailable: item.is_available,
      overrideAvailable: itemOv?.is_available,
    });

    const linkedGroupIds = new Set(
      itemGroups.filter((lg) => lg.item_id === item.id).map((lg) => lg.group_id)
    );
    const linkedModifierGroups = groups
      .filter((g) => linkedGroupIds.has(g.id))
      .map((g) => ({
        ...g,
        modifiers: modifiers.filter((m) => m.group_id === g.id),
      }));

    return {
      ...item,
      effectivePricePaise,
      isAvailable,
      variants: itemVariants,
      modifierGroups: linkedModifierGroups,
    };
  });

  const itemAvailabilityMap = new Map(
    resolvedItems.map((i) => [i.id, i])
  );

  const resolvedCombos = (combosRes.data ?? []).map((combo) => {
    const constituents = (comboItemsRes.data ?? []).filter(
      (ci) => ci.combo_id === combo.id
    );
    const isAvailable = resolveComboAvailability({
      comboAvailable: combo.is_available,
      items: constituents.map((ci) => {
        const baseItem = itemAvailabilityMap.get(ci.item_id);
        return {
          baseAvailable: baseItem?.is_available ?? false,
          overrideAvailable: itemOverrideMap.get(ci.item_id)?.is_available,
        };
      }),
    });

    return {
      ...combo,
      isAvailable,
      items: constituents.map((ci) => ({
        ...ci,
        itemName: itemAvailabilityMap.get(ci.item_id)?.name ?? ci.item_id,
      })),
    };
  });

  return {
    categories: categoriesRes.data ?? [],
    items: resolvedItems,
    combos: resolvedCombos,
  };
}
