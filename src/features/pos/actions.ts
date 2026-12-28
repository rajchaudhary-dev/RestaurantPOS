"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRouteAccess, type CurrentMembership } from "@/shared/auth/session";
import { rupeesSchema } from "@/shared/money/units";
import {
  buildComboOrderLine,
  buildItemOrderLine,
  computeOrderRequestHash,
  type OrderLineSnapshot,
} from "@/shared/orders/order-builder";
import { createSupabaseAdminClient } from "@/shared/supabase/admin";
import { createSupabaseServerClient } from "@/shared/supabase/server";

export interface PosActionState {
  error: string | null;
  success: string | null;
}

async function resolveOutletId(
  membership: CurrentMembership,
  requestedOutletId: FormDataEntryValue | null
): Promise<string | null> {
  if (membership.role !== "owner") {
    return membership.outletId;
  }
  const candidate = typeof requestedOutletId === "string" ? requestedOutletId : "";
  if (!candidate) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("outlets")
    .select("id")
    .eq("id", candidate)
    .eq("tenant_id", membership.tenantId)
    .maybeSingle();
  return data?.id ?? null;
}

async function resolveMenuLineOnServer(input: {
  tenantId: string;
  outletId: string;
  kind: "item" | "combo";
  itemId?: string;
  variantId?: string;
  modifierIds: string[];
  comboId?: string;
  quantity: number;
  notes: string;
}): Promise<{ ok: true; line: OrderLineSnapshot } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();

  if (input.kind === "combo" && input.comboId) {
    const { data: combo } = await supabase
      .from("combos")
      .select("id, name, price_paise, gst_rate_bps, is_available")
      .eq("id", input.comboId)
      .eq("tenant_id", input.tenantId)
      .maybeSingle();
    if (!combo) return { ok: false, error: "Combo not found" };

    const { data: comboItems } = await supabase
      .from("combo_items")
      .select("item_id, variant_id, quantity")
      .eq("combo_id", combo.id);
    const itemIds = (comboItems ?? []).map((ci) => ci.item_id);

    const [itemsRes, variantsRes, overridesRes] = await Promise.all([
      supabase.from("menu_items").select("id, name, is_available").in("id", itemIds),
      supabase.from("menu_variants").select("id, item_id, name").in("item_id", itemIds),
      supabase
        .from("outlet_item_overrides")
        .select("item_id, is_available")
        .eq("outlet_id", input.outletId)
        .in("item_id", itemIds),
    ]);

    const itemMap = new Map((itemsRes.data ?? []).map((i) => [i.id, i]));
    const variantMap = new Map((variantsRes.data ?? []).map((v) => [v.id, v]));
    const itemsWithVariants = new Set((variantsRes.data ?? []).map((v) => v.item_id));
    const ovMap = new Map((overridesRes.data ?? []).map((o) => [o.item_id, o]));

    return buildComboOrderLine({
      combo: {
        id: combo.id,
        name: combo.name,
        pricePaise: combo.price_paise,
        gstRateBps: combo.gst_rate_bps,
        isAvailable: combo.is_available,
      },
      constituents: (comboItems ?? []).map((ci) => ({
        itemId: ci.item_id,
        name: itemMap.get(ci.item_id)?.name ?? ci.item_id,
        variantId: ci.variant_id,
        variantName: ci.variant_id ? variantMap.get(ci.variant_id)?.name ?? null : null,
        itemHasVariants: itemsWithVariants.has(ci.item_id),
        quantity: ci.quantity,
        baseAvailable: itemMap.get(ci.item_id)?.is_available ?? false,
        overrideAvailable: ovMap.get(ci.item_id)?.is_available,
      })),
      quantity: input.quantity,
      notes: input.notes,
    });
  }

  if (!input.itemId) return { ok: false, error: "Item is required" };

  const [itemRes, variantsRes, itemOvRes, linkRes] = await Promise.all([
    supabase
      .from("menu_items")
      .select("id, name, base_price_paise, gst_rate_bps, is_available")
      .eq("id", input.itemId)
      .eq("tenant_id", input.tenantId)
      .maybeSingle(),
    supabase
      .from("menu_variants")
      .select("id, name, price_paise")
      .eq("item_id", input.itemId),
    supabase
      .from("outlet_item_overrides")
      .select("price_paise, is_available")
      .eq("outlet_id", input.outletId)
      .eq("item_id", input.itemId)
      .maybeSingle(),
    supabase
      .from("item_modifier_groups")
      .select("group_id")
      .eq("item_id", input.itemId),
  ]);

  const item = itemRes.data;
  if (!item) return { ok: false, error: "Menu item not found" };

  const variants = variantsRes.data ?? [];
  const selectedVariant = input.variantId
    ? variants.find((v) => v.id === input.variantId)
    : undefined;
  if (input.variantId && !selectedVariant) {
    return { ok: false, error: "Selected variant does not belong to item" };
  }

  const varOvRes = selectedVariant
    ? await supabase
        .from("outlet_variant_overrides")
        .select("price_paise")
        .eq("outlet_id", input.outletId)
        .eq("variant_id", selectedVariant.id)
        .maybeSingle()
    : { data: null };

  const groupIds = (linkRes.data ?? []).map((l) => l.group_id);
  const [groupsRes, modsRes] =
    groupIds.length > 0
      ? await Promise.all([
          supabase
            .from("modifier_groups")
            .select("id, name, min_select, max_select")
            .in("id", groupIds),
          supabase
            .from("modifiers")
            .select("id, group_id, name, price_delta_paise, is_available")
            .in("group_id", groupIds),
        ])
      : [{ data: [] }, { data: [] }];

  const linkedGroups = (groupsRes.data ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    minSelect: g.min_select,
    maxSelect: g.max_select,
    modifiers: (modsRes.data ?? [])
      .filter((m) => m.group_id === g.id)
      .map((m) => ({
        id: m.id,
        name: m.name,
        priceDeltaPaise: m.price_delta_paise,
        isAvailable: m.is_available,
      })),
  }));

  return buildItemOrderLine({
    item: {
      id: item.id,
      name: item.name,
      basePricePaise: item.base_price_paise,
      overridePricePaise: itemOvRes.data?.price_paise,
      gstRateBps: item.gst_rate_bps,
      isAvailable: item.is_available,
      overrideAvailable: itemOvRes.data?.is_available,
      hasVariants: variants.length > 0,
    },
    variant: selectedVariant
      ? {
          id: selectedVariant.id,
          name: selectedVariant.name,
          pricePaise: selectedVariant.price_paise,
          overridePricePaise: varOvRes.data?.price_paise,
        }
      : undefined,
    linkedGroups,
    selectedModifierIds: input.modifierIds,
    quantity: input.quantity,
    notes: input.notes,
  });
}

function toSqlLine(line: OrderLineSnapshot) {
  return {
    item_id: line.itemId,
    variant_id: line.variantId,
    combo_id: line.comboId,
    name_snapshot: line.nameSnapshot,
    variant_name_snapshot: line.variantNameSnapshot,
    modifiers_snapshot: line.modifiersSnapshot.map((m) => ({
      id: m.id,
      name: m.name,
      price_delta_paise: m.priceDeltaPaise,
    })),
    combo_components_snapshot: (line.comboComponentsSnapshot ?? []).map((c) => ({
      item_id: c.itemId,
      name: c.name,
      variant_name: c.variantName,
      quantity: c.quantity,
    })),
    unit_price_paise: line.unitPricePaise,
    quantity: line.quantity,
    gst_rate_bps: line.gstRateBps,
    notes: line.notes,
  };
}

export async function createFloorTableAction(
  _prev: PosActionState,
  formData: FormData
): Promise<PosActionState> {
  const membership = await requireRouteAccess("/pos");
  const outletId = await resolveOutletId(membership, formData.get("outletId"));
  if (!outletId) return { error: "Valid outlet is required", success: null };

  const schema = z.object({
    name: z.string().trim().min(1).max(40),
    capacity: z.coerce.number().int().min(1).max(50),
  });
  const parsed = schema.safeParse({
    name: formData.get("name"),
    capacity: formData.get("capacity") ?? 4,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid table", success: null };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("create_floor_table", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: outletId,
    p_name: parsed.data.name,
    p_capacity: parsed.data.capacity,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/pos");
  return { error: null, success: `Table "${parsed.data.name}" created.` };
}

const optionalUuid = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? undefined : v),
  z.string().uuid().optional()
);

const orderLineInputSchema = z.object({
  comboId: optionalUuid,
  itemId: optionalUuid,
  variantId: optionalUuid,
  modifierIds: z.array(z.string().uuid()),
  quantity: z.coerce.number().int().min(1, "Quantity must be at least 1"),
  notes: z.string().trim().max(300).default(""),
});

export async function createOrderAction(
  _prev: PosActionState,
  formData: FormData
): Promise<PosActionState> {
  const membership = await requireRouteAccess("/pos");
  const outletId = await resolveOutletId(membership, formData.get("outletId"));
  if (!outletId) return { error: "Valid outlet is required", success: null };

  const parsed = orderLineInputSchema
    .extend({
      tableId: optionalUuid,
      idempotencyKey: z.string().min(1),
    })
    .safeParse({
      tableId: formData.get("tableId"),
      comboId: formData.get("comboId"),
      itemId: formData.get("itemId"),
      variantId: formData.get("variantId"),
      modifierIds: formData
        .getAll("modifierIds")
        .filter((v): v is string => typeof v === "string" && v.length > 0),
      quantity: formData.get("quantity") ?? 1,
      notes: formData.get("notes") ?? "",
      idempotencyKey: formData.get("idempotencyKey") ?? crypto.randomUUID(),
    });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid order input",
      success: null,
    };
  }

  const kind = parsed.data.comboId ? "combo" : "item";
  const resolved = await resolveMenuLineOnServer({
    tenantId: membership.tenantId,
    outletId,
    kind,
    itemId: parsed.data.itemId,
    variantId: parsed.data.variantId,
    modifierIds: parsed.data.modifierIds,
    comboId: parsed.data.comboId,
    quantity: parsed.data.quantity,
    notes: parsed.data.notes,
  });

  if (!resolved.ok) return { error: resolved.error, success: null };

  const tableId = parsed.data.tableId ?? null;
  const sqlLine = toSqlLine(resolved.line);
  const requestHash = computeOrderRequestHash({
    tableId,
    notes: parsed.data.notes,
    lines: [sqlLine],
  });

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("create_order", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: outletId,
    p_table_id: tableId,
    p_idempotency_key: parsed.data.idempotencyKey,
    p_request_hash: requestHash,
    p_notes: parsed.data.notes,
    p_lines: [sqlLine],
  });
  if (error) {
    if (
      tableId &&
      (error.code === "23505" ||
        /active order|already.*order|not available|occupied/i.test(error.message ?? ""))
    ) {
      revalidatePath("/pos");
      return {
        error: "Another device already opened an order on this table. Loaded the current order.",
        success: null,
      };
    }
    return { error: error.message, success: null };
  }

  revalidatePath("/pos");
  return { error: null, success: "Order created." };
}

export async function addOrderLineAction(
  _prev: PosActionState,
  formData: FormData
): Promise<PosActionState> {
  const membership = await requireRouteAccess("/pos");
  const outletId = await resolveOutletId(membership, formData.get("outletId"));
  if (!outletId) return { error: "Valid outlet is required", success: null };

  const parsed = orderLineInputSchema
    .extend({ orderId: z.string().uuid("Valid order is required") })
    .safeParse({
      orderId: formData.get("orderId"),
      comboId: formData.get("comboId"),
      itemId: formData.get("itemId"),
      variantId: formData.get("variantId"),
      modifierIds: formData
        .getAll("modifierIds")
        .filter((v): v is string => typeof v === "string" && v.length > 0),
      quantity: formData.get("quantity") ?? 1,
      notes: formData.get("notes") ?? "",
    });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid line input",
      success: null,
    };
  }

  const resolved = await resolveMenuLineOnServer({
    tenantId: membership.tenantId,
    outletId,
    kind: parsed.data.comboId ? "combo" : "item",
    itemId: parsed.data.itemId,
    variantId: parsed.data.variantId,
    modifierIds: parsed.data.modifierIds,
    comboId: parsed.data.comboId,
    quantity: parsed.data.quantity,
    notes: parsed.data.notes,
  });

  if (!resolved.ok) return { error: resolved.error, success: null };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("add_order_line", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: outletId,
    p_order_id: parsed.data.orderId,
    p_line: toSqlLine(resolved.line),
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/pos");
  return { error: null, success: "Line added." };
}

export async function updateOrderLineQtyAction(
  _prev: PosActionState,
  formData: FormData
): Promise<PosActionState> {
  const membership = await requireRouteAccess("/pos");
  const outletId = await resolveOutletId(membership, formData.get("outletId"));
  if (!outletId) return { error: "Valid outlet is required", success: null };

  const parsed = z
    .object({
      orderId: z.string().uuid("Valid order is required"),
      lineId: z.string().uuid("Valid line is required"),
      quantity: z.coerce.number().int().min(1, "Quantity must be at least 1"),
    })
    .safeParse({
      orderId: formData.get("orderId"),
      lineId: formData.get("lineId"),
      quantity: formData.get("quantity"),
    });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid quantity",
      success: null,
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("update_order_line_qty", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: outletId,
    p_order_id: parsed.data.orderId,
    p_line_id: parsed.data.lineId,
    p_quantity: parsed.data.quantity,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/pos");
  return { error: null, success: "Quantity updated." };
}

export async function removeOrderLineAction(
  _prev: PosActionState,
  formData: FormData
): Promise<PosActionState> {
  const membership = await requireRouteAccess("/pos");
  const outletId = await resolveOutletId(membership, formData.get("outletId"));
  if (!outletId) return { error: "Valid outlet is required", success: null };

  const parsed = z
    .object({
      orderId: z.string().uuid("Valid order is required"),
      lineId: z.string().uuid("Valid line is required"),
    })
    .safeParse({
      orderId: formData.get("orderId"),
      lineId: formData.get("lineId"),
    });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid line",
      success: null,
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("remove_order_line", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: outletId,
    p_order_id: parsed.data.orderId,
    p_line_id: parsed.data.lineId,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/pos");
  return { error: null, success: "Line removed." };
}

export async function transferOrderTableAction(
  _prev: PosActionState,
  formData: FormData
): Promise<PosActionState> {
  const membership = await requireRouteAccess("/pos");
  const outletId = await resolveOutletId(membership, formData.get("outletId"));
  if (!outletId) return { error: "Valid outlet is required", success: null };

  const parsed = z
    .object({
      orderId: z.string().uuid("Valid order is required"),
      targetTableId: z.string().uuid("Valid target table is required"),
    })
    .safeParse({
      orderId: formData.get("orderId"),
      targetTableId: formData.get("targetTableId"),
    });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid table transfer",
      success: null,
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("transfer_order_table", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: outletId,
    p_order_id: parsed.data.orderId,
    p_target_table_id: parsed.data.targetTableId,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/pos");
  return { error: null, success: "Table transferred." };
}

export async function generateBillAction(
  _prev: PosActionState,
  formData: FormData
): Promise<PosActionState> {
  const membership = await requireRouteAccess("/pos");
  const outletId = await resolveOutletId(membership, formData.get("outletId"));
  if (!outletId) return { error: "Valid outlet is required", success: null };

  const parsed = z
    .object({ orderId: z.string().uuid("Valid order is required") })
    .safeParse({ orderId: formData.get("orderId") });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid order",
      success: null,
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("generate_bill", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: outletId,
    p_order_id: parsed.data.orderId,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/pos");
  return { error: null, success: "Bill generated." };
}

export async function applyDiscountAction(
  _prev: PosActionState,
  formData: FormData
): Promise<PosActionState> {
  const membership = await requireRouteAccess("/pos");
  const outletId = await resolveOutletId(membership, formData.get("outletId"));
  if (!outletId) return { error: "Valid outlet is required", success: null };

  const parsed = z
    .object({
      billId: z.string().uuid("Valid bill is required"),
      discountPaise: rupeesSchema("Discount"),
      reason: z.string().trim().min(1, "Discount reason is required").max(300),
    })
    .safeParse({
      billId: formData.get("billId"),
      discountPaise: formData.get("discountAmount"),
      reason: formData.get("reason"),
    });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid discount",
      success: null,
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("apply_bill_discount", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: outletId,
    p_bill_id: parsed.data.billId,
    p_discount_paise: parsed.data.discountPaise,
    p_reason: parsed.data.reason,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/pos");
  return { error: null, success: "Discount applied." };
}

export async function recordPaymentAction(
  _prev: PosActionState,
  formData: FormData
): Promise<PosActionState> {
  const membership = await requireRouteAccess("/pos");
  const outletId = await resolveOutletId(membership, formData.get("outletId"));
  if (!outletId) return { error: "Valid outlet is required", success: null };

  const parsed = z
    .object({
      billId: z.string().uuid("Valid bill is required"),
      method: z.enum(["cash", "upi", "card"]),
      amountPaise: rupeesSchema("Payment amount").refine((v) => v >= 1, {
        message: "Payment amount must be greater than ₹0",
      }),
      idempotencyKey: z.string().min(1),
    })
    .safeParse({
      billId: formData.get("billId"),
      method: formData.get("method") ?? "cash",
      amountPaise: formData.get("amount"),
      idempotencyKey: formData.get("idempotencyKey") ?? crypto.randomUUID(),
    });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid payment",
      success: null,
    };
  }

  const requestHash = computeOrderRequestHash({
    billId: parsed.data.billId,
    method: parsed.data.method,
    amountPaise: parsed.data.amountPaise,
  });

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("record_payment", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: outletId,
    p_bill_id: parsed.data.billId,
    p_method: parsed.data.method,
    p_amount_paise: parsed.data.amountPaise,
    p_idempotency_key: parsed.data.idempotencyKey,
    p_request_hash: requestHash,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/pos");
  return { error: null, success: "Payment recorded." };
}

export async function voidOrderOrBillAction(
  _prev: PosActionState,
  formData: FormData
): Promise<PosActionState> {
  const membership = await requireRouteAccess("/pos");
  const outletId = await resolveOutletId(membership, formData.get("outletId"));
  if (!outletId) return { error: "Valid outlet is required", success: null };

  const parsed = z
    .object({
      orderId: z.string().uuid("Valid order is required"),
      reason: z.string().trim().min(1, "Void reason is required").max(300),
    })
    .safeParse({
      orderId: formData.get("orderId"),
      reason: formData.get("reason"),
    });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid void request",
      success: null,
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("void_order_or_bill", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: outletId,
    p_order_id: parsed.data.orderId,
    p_reason: parsed.data.reason,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/pos");
  return { error: null, success: "Order voided." };
}

export async function sendToKitchenAction(
  _prev: PosActionState,
  formData: FormData
): Promise<PosActionState> {
  const membership = await requireRouteAccess("/pos");
  const outletId = await resolveOutletId(membership, formData.get("outletId"));
  if (!outletId) return { error: "Valid outlet is required", success: null };

  const parsed = z
    .object({
      orderId: z.string().uuid("Valid order is required"),
      idempotencyKey: z.string().min(1),
    })
    .safeParse({
      orderId: formData.get("orderId"),
      idempotencyKey: formData.get("idempotencyKey") ?? crypto.randomUUID(),
    });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid send-to-kitchen request",
      success: null,
    };
  }

  const requestHash = computeOrderRequestHash({
    orderId: parsed.data.orderId,
    outletId,
  });

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("send_to_kitchen", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: outletId,
    p_order_id: parsed.data.orderId,
    p_idempotency_key: parsed.data.idempotencyKey,
    p_request_hash: requestHash,
    p_line_stations: [],
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/pos");
  revalidatePath("/kitchen");
  return { error: null, success: "Sent to kitchen." };
}

export async function cancelKotLineAction(
  _prev: PosActionState,
  formData: FormData
): Promise<PosActionState> {
  const membership = await requireRouteAccess("/pos");
  const outletId = await resolveOutletId(membership, formData.get("outletId"));
  if (!outletId) return { error: "Valid outlet is required", success: null };

  const parsed = z
    .object({
      orderLineId: z.string().uuid("Valid order line is required"),
      reason: z.string().trim().min(1, "Cancel reason is required").max(300),
    })
    .safeParse({
      orderLineId: formData.get("orderLineId"),
      reason: formData.get("reason"),
    });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid cancel request",
      success: null,
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("cancel_kot_line", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: outletId,
    p_order_line_id: parsed.data.orderLineId,
    p_reason: parsed.data.reason,
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/pos");
  revalidatePath("/kitchen");
  return { error: null, success: "Line cancelled." };
}

export async function markKotServedAction(
  _prev: PosActionState,
  formData: FormData
): Promise<PosActionState> {
  const membership = await requireRouteAccess("/pos");
  const outletId = await resolveOutletId(membership, formData.get("outletId"));
  if (!outletId) return { error: "Valid outlet is required", success: null };

  const parsed = z
    .object({
      kotId: z.string().uuid("Valid KOT is required"),
    })
    .safeParse({
      kotId: formData.get("kotId"),
    });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid KOT",
      success: null,
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("advance_kot_status", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: outletId,
    p_kot_id: parsed.data.kotId,
    p_next_status: "served",
  });
  if (error) return { error: error.message, success: null };

  revalidatePath("/pos");
  revalidatePath("/kitchen");
  return { error: null, success: "Ticket marked served." };
}
