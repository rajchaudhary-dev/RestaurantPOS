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
  deleteModifierGroupSchema,
  deleteModifierSchema,
  itemOverrideSchema,
  linkItemModifierGroupSchema,
  removeComboItemSchema,
  updateItemSchema,
  updateModifierSchema,
  updateVariantSchema,
  variantOverrideSchema,
} from "@/shared/menu/schemas";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { sanitizeAdminError } from "./admin-error";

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
  if (error) {
    return {
      error: sanitizeAdminError("createCategoryAction", error, "Failed to create category."),
      success: null,
    };
  }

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
    basePricePaise: formData.get("basePrice"),
    gstRateBps: formData.get("gstPercent"),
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
  if (error) {
    return {
      error: sanitizeAdminError("createItemAction", error, "Failed to create menu item."),
      success: null,
    };
  }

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
    pricePaise: formData.get("price"),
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
  if (error) {
    if (error.message?.includes("used in a combo without a variant_id")) {
      console.error("[createVariantAction]", error);
      const [itemRes, comboLinksRes] = await Promise.all([
        supabase
          .from("menu_items")
          .select("name")
          .eq("id", parsed.data.itemId)
          .eq("tenant_id", membership.tenantId)
          .maybeSingle(),
        supabase
          .from("combo_items")
          .select("combo_id")
          .eq("item_id", parsed.data.itemId)
          .eq("tenant_id", membership.tenantId)
          .is("variant_id", null),
      ]);
      const comboIds = (comboLinksRes.data ?? []).map((c) => c.combo_id);
      const combosRes =
        comboIds.length > 0
          ? await supabase
              .from("combos")
              .select("name")
              .in("id", comboIds)
              .eq("tenant_id", membership.tenantId)
          : { data: [] as Array<{ name: string }> };

      const itemName = itemRes.data?.name ?? "This item";
      const comboNames = (combosRes.data ?? []).map((c) => c.name).filter(Boolean);
      if (comboNames.length > 0) {
        return {
          error: `${itemName} is part of ${comboNames.join(", ")}. Remove it from the combo, add the sizes, then add it back and choose a size.`,
          success: null,
        };
      }
      return {
        error: `${itemName} is part of a combo without a size. Remove it from the combo, add the sizes, then add it back and choose a size.`,
        success: null,
      };
    }
    return {
      error: sanitizeAdminError("createVariantAction", error, "Failed to create variant."),
      success: null,
    };
  }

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
  if (error) {
    return {
      error: sanitizeAdminError(
        "createModifierGroupAction",
        error,
        "Failed to create modifier group."
      ),
      success: null,
    };
  }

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
    priceDeltaPaise: formData.get("priceDelta") ?? "0",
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
  if (error) {
    return {
      error: sanitizeAdminError("createModifierAction", error, "Failed to create modifier."),
      success: null,
    };
  }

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
  if (error) {
    return {
      error: sanitizeAdminError(
        "linkItemModifierGroupAction",
        error,
        "Failed to link modifier group."
      ),
      success: null,
    };
  }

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
    pricePaise: formData.get("price"),
    gstRateBps: formData.get("gstPercent"),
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
  if (error) {
    return {
      error: sanitizeAdminError("createComboAction", error, "Failed to create combo."),
      success: null,
    };
  }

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
  if (error) {
    return {
      error: sanitizeAdminError("addComboItemAction", error, "Failed to add item to combo."),
      success: null,
    };
  }

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: "Item added to combo." };
}

export async function removeComboItemAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can edit the shared menu.", success: null };
  }

  const parsed = removeComboItemSchema.safeParse({
    comboId: formData.get("comboId"),
    itemId: formData.get("itemId"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid combo item", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("combo_items")
    .delete()
    .eq("tenant_id", membership.tenantId)
    .eq("combo_id", parsed.data.comboId)
    .eq("item_id", parsed.data.itemId);
  if (error) {
    return {
      error: sanitizeAdminError("removeComboItemAction", error, "Failed to remove item from combo."),
      success: null,
    };
  }

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: "Item removed from combo." };
}

export async function upsertItemOverrideAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");

  const parsed = itemOverrideSchema.safeParse({
    outletId: formData.get("outletId"),
    itemId: formData.get("itemId"),
    pricePaise: formData.get("price") ?? "",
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
  if (error) {
    return {
      error: sanitizeAdminError(
        "upsertItemOverrideAction",
        error,
        "Failed to save item outlet override."
      ),
      success: null,
    };
  }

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
    pricePaise: formData.get("price") ?? "",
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
  if (error) {
    return {
      error: sanitizeAdminError(
        "upsertVariantOverrideAction",
        error,
        "Failed to save variant outlet override."
      ),
      success: null,
    };
  }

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
    basePricePaise: formData.get("basePrice"),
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
  if (error) {
    return {
      error: sanitizeAdminError("updateItemAction", error, "Failed to update item."),
      success: null,
    };
  }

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
    priceDeltaPaise: formData.get("priceDelta"),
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
  if (error) {
    return {
      error: sanitizeAdminError("updateModifierAction", error, "Failed to update modifier."),
      success: null,
    };
  }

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
    pricePaise: formData.get("price"),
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
  if (error) {
    return {
      error: sanitizeAdminError("updateVariantAction", error, "Failed to update variant price."),
      success: null,
    };
  }

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: "Variant price updated." };
}

export async function deleteModifierAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can edit the shared menu.", success: null };
  }

  const parsed = deleteModifierSchema.safeParse({
    modifierId: formData.get("modifierId"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid modifier", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { data: mod, error: modErr } = await supabase
    .from("modifiers")
    .select("id, name, group_id, is_available")
    .eq("id", parsed.data.modifierId)
    .eq("tenant_id", membership.tenantId)
    .maybeSingle();

  if (modErr) {
    return {
      error: sanitizeAdminError("deleteModifierAction:lookup", modErr, "Failed to look up modifier."),
      success: null,
    };
  }
  if (!mod) {
    return { error: "Modifier not found or already deleted.", success: null };
  }

  const [{ data: group, error: groupErr }, { count: availableCount, error: countErr }] =
    await Promise.all([
      supabase
        .from("modifier_groups")
        .select("id, name, min_select")
        .eq("id", mod.group_id)
        .eq("tenant_id", membership.tenantId)
        .maybeSingle(),
      supabase
        .from("modifiers")
        .select("id", { count: "exact", head: true })
        .eq("group_id", mod.group_id)
        .eq("tenant_id", membership.tenantId)
        .eq("is_available", true),
    ]);

  if (groupErr || countErr) {
    return {
      error: sanitizeAdminError(
        "deleteModifierAction:groupCheck",
        groupErr ?? countErr ?? { message: "Group lookup failed" },
        "Failed to verify modifier group minimum."
      ),
      success: null,
    };
  }

  if (group && group.min_select > 0) {
    const remainingAvailable = mod.is_available
      ? (availableCount ?? 0) - 1
      : (availableCount ?? 0);
    if (remainingAvailable < group.min_select) {
      return {
        error: `Cannot delete "${mod.name}": group "${group.name}" requires at least ${group.min_select} available option(s).`,
        success: null,
      };
    }
  }

  const { data: deleted, error: delErr } = await supabase
    .from("modifiers")
    .delete()
    .eq("id", parsed.data.modifierId)
    .eq("tenant_id", membership.tenantId)
    .select("id");

  if (delErr) {
    return {
      error: sanitizeAdminError("deleteModifierAction:delete", delErr, "Failed to delete modifier."),
      success: null,
    };
  }
  if (!deleted || deleted.length === 0) {
    return { error: "Modifier not found or already deleted.", success: null };
  }

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: `Modifier "${mod.name}" deleted.` };
}

export async function deleteModifierGroupAction(
  _prev: MenuActionState,
  formData: FormData
): Promise<MenuActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can edit the shared menu.", success: null };
  }

  const parsed = deleteModifierGroupSchema.safeParse({
    groupId: formData.get("groupId"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid modifier group", success: null };
  }

  const supabase = await createSupabaseServerClient();
  const { data: deleted, error } = await supabase
    .from("modifier_groups")
    .delete()
    .eq("id", parsed.data.groupId)
    .eq("tenant_id", membership.tenantId)
    .select("id, name");

  if (error) {
    return {
      error: sanitizeAdminError(
        "deleteModifierGroupAction",
        error,
        "Failed to delete modifier group."
      ),
      success: null,
    };
  }
  if (!deleted || deleted.length === 0) {
    return { error: "Modifier group not found or already deleted.", success: null };
  }

  revalidatePath("/admin/menu");
  revalidatePath("/pos");
  return { error: null, success: `Modifier group "${deleted[0]!.name}" deleted.` };
}
