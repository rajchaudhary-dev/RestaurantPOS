"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRouteAccess, type CurrentMembership } from "@/shared/auth/session";
import { createSupabaseAdminClient } from "@/shared/supabase/admin";
import { sanitizeAdminError } from "./admin-error";

export interface AdminKitchenState {
  error: string | null;
  success: string | null;
}

function canManageOutlet(
  membership: CurrentMembership,
  outletId: string
): boolean {
  return membership.role === "owner" || membership.outletId === outletId;
}

export async function createKitchenStationAction(
  _prev: AdminKitchenState,
  formData: FormData
): Promise<AdminKitchenState> {
  const membership = await requireRouteAccess("/admin");
  const parsed = z
    .object({
      outletId: z.string().uuid("Valid outlet is required"),
      name: z.string().trim().min(1, "Station name is required").max(80),
    })
    .safeParse({
      outletId: formData.get("outletId"),
      name: formData.get("name"),
    });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid station input",
      success: null,
    };
  }
  if (!canManageOutlet(membership, parsed.data.outletId)) {
    return {
      error: "You can only manage stations for your assigned outlet.",
      success: null,
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("create_kitchen_station", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: parsed.data.outletId,
    p_name: parsed.data.name,
  });
  if (error) {
    return {
      error: sanitizeAdminError(
        "createKitchenStationAction",
        error,
        "Failed to create kitchen station."
      ),
      success: null,
    };
  }

  revalidatePath("/admin/kitchen");
  revalidatePath("/kitchen");
  return { error: null, success: `Station "${parsed.data.name}" created.` };
}

export async function renameKitchenStationAction(
  _prev: AdminKitchenState,
  formData: FormData
): Promise<AdminKitchenState> {
  const membership = await requireRouteAccess("/admin");
  const schema = z.object({
    outletId: z.string().uuid(),
    stationId: z.string().uuid(),
    name: z.string().trim().min(1, "Station name is required").max(80),
  });
  const parsed = schema.safeParse({
    outletId: formData.get("outletId"),
    stationId: formData.get("stationId"),
    name: formData.get("name"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input", success: null };
  }
  if (!canManageOutlet(membership, parsed.data.outletId)) {
    return {
      error: "You can only manage stations for your assigned outlet.",
      success: null,
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("rename_kitchen_station", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: parsed.data.outletId,
    p_station_id: parsed.data.stationId,
    p_name: parsed.data.name,
  });
  if (error) {
    return {
      error: sanitizeAdminError(
        "renameKitchenStationAction",
        error,
        "Failed to rename kitchen station."
      ),
      success: null,
    };
  }

  revalidatePath("/admin/kitchen");
  revalidatePath("/kitchen");
  return { error: null, success: `Station renamed to "${parsed.data.name}".` };
}

export async function assignItemStationAction(
  _prev: AdminKitchenState,
  formData: FormData
): Promise<AdminKitchenState> {
  const membership = await requireRouteAccess("/admin");
  const schema = z.object({
    outletId: z.string().uuid(),
    itemId: z.string().uuid(),
    stationId: z.string().uuid(),
  });
  const parsed = schema.safeParse({
    outletId: formData.get("outletId"),
    itemId: formData.get("itemId"),
    stationId: formData.get("stationId"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid assignment", success: null };
  }
  if (!canManageOutlet(membership, parsed.data.outletId)) {
    return {
      error: "You can only manage stations for your assigned outlet.",
      success: null,
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("assign_item_station", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: parsed.data.outletId,
    p_item_id: parsed.data.itemId,
    p_station_id: parsed.data.stationId,
  });
  if (error) {
    return {
      error: sanitizeAdminError(
        "assignItemStationAction",
        error,
        "Failed to assign item to kitchen station."
      ),
      success: null,
    };
  }

  revalidatePath("/admin/kitchen");
  return { error: null, success: "Item station assignment updated." };
}
