import "server-only";
import type { CurrentMembership } from "@/shared/auth/session";
import { createSupabaseAdminClient } from "@/shared/supabase/admin";
import { createSupabaseServerClient } from "@/shared/supabase/server";

export interface AdminOutletSummary {
  id: string;
  name: string;
  staffCount: number;
}

export interface AdminStaffRow {
  email: string;
  role: string;
  outletName: string;
}

export interface AdminOutletsAndStaffData {
  outlets: AdminOutletSummary[];
  staff: AdminStaffRow[];
}

/**
 * Fetches outlets for the current tenant and, for owners only, resolves staff
 * emails server-side strictly for members of the owner's own tenant.
 */
export async function getAdminOutletsAndStaff(
  membership: CurrentMembership
): Promise<AdminOutletsAndStaffData> {
  const supabase = await createSupabaseServerClient();

  const { data: outletsData } = await supabase
    .from("outlets")
    .select("id, name")
    .eq("tenant_id", membership.tenantId)
    .order("created_at");

  const rawOutlets = outletsData ?? [];
  const scopedOutlets =
    membership.role === "owner"
      ? rawOutlets
      : rawOutlets.filter((o) => o.id === membership.outletId);

  if (membership.role !== "owner") {
    return {
      outlets: scopedOutlets.map((o) => ({
        id: o.id,
        name: o.name,
        staffCount: 0,
      })),
      staff: [],
    };
  }

  const { data: membersData } = await supabase
    .from("tenant_members")
    .select("user_id, role, outlet_id")
    .eq("tenant_id", membership.tenantId)
    .order("created_at");

  const members = membersData ?? [];
  const outletNameById = new Map(rawOutlets.map((o) => [o.id, o.name]));
  const staffCountByOutlet = new Map<string, number>();
  for (const m of members) {
    if (m.outlet_id) {
      staffCountByOutlet.set(
        m.outlet_id,
        (staffCountByOutlet.get(m.outlet_id) ?? 0) + 1
      );
    }
  }

  const admin = createSupabaseAdminClient();
  const uniqueUserIds = Array.from(new Set(members.map((m) => m.user_id)));
  const emailByUserId = new Map<string, string>();

  await Promise.all(
    uniqueUserIds.map(async (uid) => {
      const { data } = await admin.auth.admin.getUserById(uid);
      if (data.user?.email) {
        emailByUserId.set(uid, data.user.email);
      }
    })
  );

  const staff: AdminStaffRow[] = members.map((m) => ({
    email: emailByUserId.get(m.user_id) ?? "Pending user",
    role: m.role,
    outletName: m.outlet_id
      ? outletNameById.get(m.outlet_id) ?? "Assigned outlet"
      : "All outlets",
  }));

  return {
    outlets: scopedOutlets.map((o) => ({
      id: o.id,
      name: o.name,
      staffCount: staffCountByOutlet.get(o.id) ?? 0,
    })),
    staff,
  };
}
