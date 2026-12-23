import Link from "next/link";
import { CreateOutletForm, CreateStaffForm } from "@/features/admin/admin-forms";
import { requireRouteAccess } from "@/shared/auth/session";
import { createSupabaseServerClient } from "@/shared/supabase/server";

export default async function AdminPage() {
  const membership = await requireRouteAccess("/admin");
  const supabase = await createSupabaseServerClient();

  const [{ data: outlets }, { data: members }] = await Promise.all([
    supabase.from("outlets").select("id, name").order("created_at"),
    supabase
      .from("tenant_members")
      .select("user_id, role, outlet_id")
      .order("created_at"),
  ]);

  const outletList = outlets ?? [];
  const memberList = members ?? [];

  return (
    <section>
      <h1>Admin</h1>
      <p>
        <Link href="/admin/menu">Manage Menu</Link> |{" "}
        <Link href="/admin/kitchen">Manage Kitchen Stations</Link>
      </p>

      <div>
        <h2>Outlets ({outletList.length})</h2>
        <ul>
          {outletList.map((outlet) => (
            <li key={outlet.id}>{outlet.name}</li>
          ))}
        </ul>
      </div>

      <div>
        <h2>Team Members ({memberList.length})</h2>
        <ul>
          {memberList.map((member) => (
            <li key={member.user_id}>
              {member.user_id} — {member.role}
              {member.outlet_id ? ` (outlet: ${member.outlet_id})` : " (all outlets)"}
            </li>
          ))}
        </ul>
      </div>

      {membership.role === "owner" ? (
        <div>
          <CreateOutletForm />
          <CreateStaffForm outlets={outletList} />
        </div>
      ) : null}
    </section>
  );
}
