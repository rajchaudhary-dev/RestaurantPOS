"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRouteAccess } from "@/shared/auth/session";
import { createSupabaseAdminClient } from "@/shared/supabase/admin";

export interface KitchenActionState {
  error: string | null;
}

const advanceKotStatusSchema = z.object({
  outletId: z.string().uuid("Valid outlet is required"),
  kotId: z.string().uuid("Valid KOT is required"),
  nextStatus: z.enum(["preparing", "ready", "served"]),
});

export async function advanceKotStatusAction(
  _prev: KitchenActionState,
  formData: FormData
): Promise<KitchenActionState> {
  const membership = await requireRouteAccess("/kitchen");
  const parsed = advanceKotStatusSchema.safeParse({
    outletId: formData.get("outletId"),
    kotId: formData.get("kotId"),
    nextStatus: formData.get("nextStatus"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid KOT update" };
  }

  if (parsed.data.nextStatus === "served" && membership.role === "kitchen") {
    return { error: "Kitchen staff cannot mark tickets served." };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("advance_kot_status", {
    p_actor_id: membership.userId,
    p_tenant_id: membership.tenantId,
    p_outlet_id: parsed.data.outletId,
    p_kot_id: parsed.data.kotId,
    p_next_status: parsed.data.nextStatus,
  });

  if (error) return { error: error.message };
  revalidatePath("/kitchen");
  revalidatePath("/pos");
  return { error: null };
}
