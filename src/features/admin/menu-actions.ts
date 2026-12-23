"use server";

import { revalidatePath } from "next/cache";
import { requireRouteAccess, type CurrentMembership } from "@/shared/auth/session";
import {
  addComboItemSchema,
  createCategorySchema,
  createComboSchema,
  createItemSchema,
  createModifierGroupSchema,
  createModifierSchema,
  createVariantSchema,
  itemOverrideSchema,
  linkItemModifierGroupSchema,
  updateItemSchema,
  updateModifierSchema,
  updateVariantSchema,
  variantOverrideSchema,
} from "@/shared/menu/schemas";
import { createSupabaseServerClient } from "@/shared/supabase/server";

export interface MenuActionState {
  error: string | null;
  success: string | null;
}

function canEditOutletOverride(
  membership: CurrentMembership,
  outletId: string
): boolean {
  if (membership.role === "owner") return true;
  return membership.role === "manager" && membership.outletId === outletId;
}

export async function createCategoryAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can edit the shared menu.", success: null };
  }

  const parsed = createCategorySchema.safeParse({
    name: formData.get("name"),
    sortOrder: formData.get("sortOrder") ?? 0,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid category", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("menu_categories").insert({
    tenant_id: membership.tenantId,
    name: parsed.data.name,
    sort_order: parsed.data.sortOrder,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: `Category "${parsed.data.name}" created.` };
}

export async function createItemAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can edit the shared menu.", success: null };
  }

  const parsed = createItemSchema.safeParse({
    categoryId: formData.get("categoryId"),
    name: formData.get("name"),
    description: formData.get("description") ?? "",
    basePricePaise: formData.get("basePricePaise"),
    gstRateBps: formData.get("gstRateBps"),
    isVeg: formData.get("isVeg") === "on",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid item", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("menu_items").insert({
    tenant_id: membership.tenantId,
    category_id: parsed.data.categoryId,
    name: parsed.data.name,
    description: parsed.data.description,
    base_price_paise: parsed.data.basePricePaise,
    gst_rate_bps: parsed.data.gstRateBps,
    is_veg: parsed.data.isVeg,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: `Item "${parsed.data.name}" created.` };
}

export async function createVariantAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can edit the shared menu.", success: null };
  }

  const parsed = createVariantSchema.safeParse({
    itemId: formData.get("itemId"),
    name: formData.get("name"),
    pricePaise: formData.get("pricePaise"),
    sortOrder: formData.get("sortOrder") ?? 0,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid variant", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("menu_variants").insert({
    tenant_id: membership.tenantId,
    item_id: parsed.data.itemId,
    name: parsed.data.name,
    price_paise: parsed.data.pricePaise,
    sort_order: parsed.data.sortOrder,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: `Variant "${parsed.data.name}" created.` };
}

export async function createModifierGroupAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can edit the shared menu.", success: null };
  }

  const parsed = createModifierGroupSchema.safeParse({
    name: formData.get("name"),
    minSelect: formData.get("minSelect"),
    maxSelect: formData.get("maxSelect"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid modifier group", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("modifier_groups").insert({
    tenant_id: membership.tenantId,
    name: parsed.data.name,
    min_select: parsed.data.minSelect,
    max_select: parsed.data.maxSelect,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: `Modifier group "${parsed.data.name}" created.` };
}

export async function createModifierAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can edit the shared menu.", success: null };
  }

  const parsed = createModifierSchema.safeParse({
    groupId: formData.get("groupId"),
    name: formData.get("name"),
    priceDeltaPaise: formData.get("priceDeltaPaise") ?? 0,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid modifier", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("modifiers").insert({
    tenant_id: membership.tenantId,
    group_id: parsed.data.groupId,
    name: parsed.data.name,
    price_delta_paise: parsed.data.priceDeltaPaise,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: `Modifier "${parsed.data.name}" created.` };
}

export async function linkItemModifierGroupAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can edit the shared menu.", success: null };
  }

  const parsed = linkItemModifierGroupSchema.safeParse({
    itemId: formData.get("itemId"),
    groupId: formData.get("groupId"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid link", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("item_modifier_groups").insert({
    tenant_id: membership.tenantId,
    item_id: parsed.data.itemId,
    group_id: parsed.data.groupId,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: "Modifier group linked to item." };
}

export async function createComboAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can edit the shared menu.", success: null };
  }

  const parsed = createComboSchema.safeParse({
    name: formData.get("name"),
    pricePaise: formData.get("pricePaise"),
    gstRateBps: formData.get("gstRateBps"),
    isVeg: formData.get("isVeg") === "on",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid combo", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("combos").insert({
    tenant_id: membership.tenantId,
    name: parsed.data.name,
    price_paise: parsed.data.pricePaise,
    gst_rate_bps: parsed.data.gstRateBps,
    is_veg: parsed.data.isVeg,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: `Combo "${parsed.data.name}" created.` };
}

export async function addComboItemAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can edit the shared menu.", success: null };
  }

  const rawVariantId = formData.get("variantId");
  const parsed = addComboItemSchema.safeParse({
    comboId: formData.get("comboId"),
    itemId: formData.get("itemId"),
    variantId: rawVariantId ? String(rawVariantId) : undefined,
    quantity: formData.get("quantity") ?? 1,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid combo item", success: null };
  }

  const supabase = await createSupabaseServerClient();

  if (!parsed.data.variantId) {
    const { count } = await supabase
      .from("menu_variants")
      .select("id", { count: "exact", head: true })
      .eq("item_id", parsed.data.itemId)
      .eq("tenant_id", membership.tenantId);
    if ((count ?? 0) > 0) {
      return {
        error: "This item has variants; please select a variant for the combo.",
        success: null,
      };
    }
  }

  const { error } = await supabase.from("combo_items").insert({
    tenant_id: membership.tenantId,
    combo_id: parsed.data.comboId,
    item_id: parsed.data.itemId,
    variant_id: parsed.data.variantId ?? null,
    quantity: parsed.data.quantity,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: "Item added to combo." };
}

export async function upsertItemOverrideAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");

  const parsed = itemOverrideSchema.safeParse({
    outletId: formData.get("outletId"),
    itemId: formData.get("itemId"),
    pricePaise: formData.get("pricePaise") ?? "",
    isAvailable: formData.get("isAvailable") === "on",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid override", success: null };
  }

  if (!canEditOutletOverride(membership, parsed.data.outletId)) {
    return { error: "You can only edit overrides for your assigned outlet.", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("outlet_item_overrides").upsert({
    tenant_id: membership.tenantId,
    outlet_id: parsed.data.outletId,
    item_id: parsed.data.itemId,
    price_paise: parsed.data.pricePaise,
    is_available: parsed.data.isAvailable,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: "Item outlet override saved." };
}

export async function upsertVariantOverrideAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");

  const parsed = variantOverrideSchema.safeParse({
    outletId: formData.get("outletId"),
    variantId: formData.get("variantId"),
    pricePaise: formData.get("pricePaise") ?? "",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid variant override", success: null };
  }

  if (!canEditOutletOverride(membership, parsed.data.outletId)) {
    return { error: "You can only edit overrides for your assigned outlet.", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("outlet_variant_overrides").upsert({
    tenant_id: membership.tenantId,
    outlet_id: parsed.data.outletId,
    variant_id: parsed.data.variantId,
    price_paise: parsed.data.pricePaise,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: "Variant outlet override saved." };
}

export async function updateItemAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can edit the shared menu.", success: null };
  }

  const parsed = updateItemSchema.safeParse({
    itemId: formData.get("itemId"),
    name: formData.get("name"),
    basePricePaise: formData.get("basePricePaise"),
    isAvailable: formData.get("isAvailable") === "on",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid item update", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("menu_items")
    .update({
      name: parsed.data.name,
      base_price_paise: parsed.data.basePricePaise,
      is_available: parsed.data.isAvailable,
    })
    .eq("id", parsed.data.itemId)
    .eq("tenant_id", membership.tenantId);
  if (error) return { error: error.message, success: null };

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: `Item "${parsed.data.name}" updated.` };
}

export async function updateModifierAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can edit the shared menu.", success: null };
  }

  const parsed = updateModifierSchema.safeParse({
    modifierId: formData.get("modifierId"),
    name: formData.get("name"),
    priceDeltaPaise: formData.get("priceDeltaPaise"),
    isAvailable: formData.get("isAvailable") === "on",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid modifier update", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("modifiers")
    .update({
      name: parsed.data.name,
      price_delta_paise: parsed.data.priceDeltaPaise,
      is_available: parsed.data.isAvailable,
    })
    .eq("id", parsed.data.modifierId)
    .eq("tenant_id", membership.tenantId);
  if (error) return { error: error.message, success: null };

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: `Modifier "${parsed.data.name}" updated.` };
}

export async function updateVariantAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can edit the shared menu.", success: null };
  }

  const parsed = updateVariantSchema.safeParse({
    variantId: formData.get("variantId"),
    pricePaise: formData.get("pricePaise"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid variant update", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("menu_variants")
    .update({ price_paise: parsed.data.pricePaise })
    .eq("id", parsed.data.variantId)
    .eq("tenant_id", membership.tenantId);
  if (error) return { error: error.message, success: null };

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: "Variant price updated." };
}
