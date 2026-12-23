"use server";

import { revalidatePath } from "next/cache";
import { requireRouteAccess } from "@/shared/auth/session";
import { createSupabaseAdminClient } from "@/shared/supabase/admin";

export interface KitchenActionState {
  error: string | null;
}

export async function advanceKotStatusAction(
  _prev: KitchenActionState,
  formData: FormData
): Promise<KitchenActionState> {
  const membership = await requireRouteAccess("/kitchen");
  const outletId = String(formData.get("outletId") ?? "");
  const kotId = String(formData.get("kotId") ?? "");
  const nextStatus = String(formData.get("nextStatus") ?? "");

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("advance_kot_status", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: outletId,
    p_kot_id: kotId,
    p_next_status: nextStatus,
  });

  if (error) return { error: error.message };
  revalidatePath("/kitchen");
  revalidatePath("/pos");
  return { error: null };
}
