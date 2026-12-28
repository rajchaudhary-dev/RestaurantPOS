"use server";

import { revalidatePath } from "next/cache";
import { requireRouteAccess } from "@/shared/auth/session";
import { createSupabaseAdminClient } from "@/shared/supabase/admin";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { sanitizeAdminError } from "./admin-error";
import { createOutletInputSchema, createStaffInputSchema } from "./staff-schema";

export interface AdminActionState {
  error: string | null;
  success: string | null;
}

export async function createOutletAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can create outlets.", success: null };
  }

  const parsed = createOutletInputSchema.safeParse({
    name: formData.get("name"),
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid outlet name",
      success: null,
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("outlets").insert({
    tenant_id: membership.tenantId,
    name: parsed.data.name,
  });

  if (error) {
    return {
      error: sanitizeAdminError("createOutletAction", error, "Failed to create outlet."),
      success: null,
    };
  }

  revalidatePath("/admin");
  return { error: null, success: `Outlet "${parsed.data.name}" created.` };
}

export async function createStaffAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  const membership = await requireRouteAccess("/admin");
  if (membership.role !== "owner") {
    return { error: "Only owners can add staff.", success: null };
  }

  const parsed = createStaffInputSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    role: formData.get("role"),
    outletId: formData.get("outletId"),
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid staff input",
      success: null,
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data: outlet, error: outletErr } = await supabase
    .from("outlets")
    .select("id")
    .eq("id", parsed.data.outletId)
    .eq("tenant_id", membership.tenantId)
    .maybeSingle();

  if (outletErr || !outlet) {
    return {
      error: "Selected outlet does not belong to your restaurant.",
      success: null,
    };
  }

  const adminClient = createSupabaseAdminClient();
  const { data: createdUser, error: createUserErr } =
    await adminClient.auth.admin.createUser({
      email: parsed.data.email,
      password: parsed.data.password,
      email_confirm: true,
    });

  if (createUserErr || !createdUser.user) {
    return {
      error: sanitizeAdminError(
        "createStaffAction:createUser",
        createUserErr ?? { message: "No user returned" },
        "Failed to create staff user."
      ),
      success: null,
    };
  }

  const { error: memberErr } = await adminClient
    .from("tenant_members")
    .insert({
      tenant_id: membership.tenantId,
      user_id: createdUser.user.id,
      role: parsed.data.role,
      outlet_id: outlet.id,
    });

  if (memberErr) {
    await adminClient.auth.admin.deleteUser(createdUser.user.id);
    return {
      error: sanitizeAdminError(
        "createStaffAction:insertMember",
        memberErr,
        "Failed to assign staff role."
      ),
      success: null,
    };
  }

  revalidatePath("/admin");
  return {
    error: null,
    success: `Staff account ${parsed.data.email} (${parsed.data.role}) created.`,
  };
}
