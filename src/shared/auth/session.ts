import "server-only";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import {
  canAccessRoute,
  isAppRole,
  type AppRole,
  type ProtectedRoute,
} from "./role-guard";

export interface CurrentMembership {
  userId: string;
  email: string | null;
  tenantId: string;
  role: AppRole;
  outletId: string | null;
}

async function getMembershipForUser(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  user: { id: string; email?: string }
): Promise<CurrentMembership | null> {
  const { data: membership, error } = await supabase
    .from("tenant_members")
    .select("tenant_id, role, outlet_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error || !membership || !isAppRole(membership.role)) {
    return null;
  }

  return {
    userId: user.id,
    email: user.email ?? null,
    tenantId: membership.tenant_id,
    role: membership.role,
    outletId: membership.outlet_id,
  };
}

/**
 * Fetches the authenticated user's membership on the server.
 * Returns null if signed out or if the user has no tenant membership yet.
 */
export async function getCurrentMembership(): Promise<CurrentMembership | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  return getMembershipForUser(supabase, user);
}

/**
 * Enforces authentication, membership, and route role authorization in server layouts.
 */
export async function requireRouteAccess(
  route: ProtectedRoute
): Promise<CurrentMembership> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const membership = await getMembershipForUser(supabase, user);
  if (!membership) {
    redirect("/onboarding");
  }

  if (!canAccessRoute(membership.role, route)) {
    redirect("/unauthorized");
  }

  return membership;
}
