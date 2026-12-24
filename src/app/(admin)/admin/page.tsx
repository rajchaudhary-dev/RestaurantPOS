import Link from "next/link";
import {
  CreateOutletForm,
  CreateStaffForm,
  StaffDirectoryTable,
} from "@/features/admin/admin-forms";
import { AdminSubNav } from "@/features/admin/admin-subnav";
import { getAdminOutletsAndStaff } from "@/features/admin/staff-repository";
import { requireRouteAccess } from "@/shared/auth/session";

export default async function AdminPage() {
  const membership = await requireRouteAccess("/admin");
  const { outlets, staff } = await getAdminOutletsAndStaff(membership);
  const isOwner = membership.role === "owner";

  return (
    <section style={{ display: "grid", gap: 16 }}>
      <div
        className="rp-label-row"
        style={{ flexWrap: "wrap", gap: 12 }}
      >
        <h1 className="rp-h1">Outlets &amp; Staff</h1>
        <AdminSubNav active="/admin" />
      </div>

      <div className={isOwner ? "rp-admin-grid" : undefined} style={{ display: isOwner ? undefined : "grid", gap: 16 }}>
        <div style={{ display: "grid", gap: 16 }}>
          <section className="rp-card" aria-labelledby="outlets-heading">
            <div className="rp-label-row" style={{ marginBottom: 12 }}>
              <h2 id="outlets-heading" className="rp-h2">
                Outlets ({outlets.length})
              </h2>
              <span className="rp-muted rp-mono">
                {isOwner ? "Owner Scope · All Locations" : "Assigned Outlet"}
              </span>
            </div>

            {outlets.length === 0 ? (
              <p className="rp-muted" style={{ margin: 0 }}>
                No outlets found.
              </p>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                  gap: 10,
                }}
              >
                {outlets.map((outlet, idx) => (
                  <div
                    key={outlet.id}
                    style={{
                      border: "1px solid var(--border)",
                      borderRadius: "var(--radius)",
                      padding: 12,
                      display: "grid",
                      gap: 8,
                    }}
                  >
                    <div className="rp-label-row">
                      <span className="rp-muted rp-mono" style={{ fontSize: 11 }}>
                        OUT-{String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="rp-badge rp-badge-success">ACTIVE</span>
                    </div>
                    <strong>{outlet.name}</strong>
                    <div className="rp-label-row" style={{ fontSize: 12 }}>
                      <span className="rp-muted">
                        {isOwner ? `${outlet.staffCount} staff` : "Outlet scope"}
                      </span>
                      <Link href="/admin/menu" style={{ fontWeight: 600 }}>
                        Overrides
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {isOwner ? (
            <StaffDirectoryTable staff={staff} />
          ) : (
            <div className="rp-card">
              <p className="rp-muted" style={{ margin: 0 }}>
                Only restaurant owners can view the full staff directory, add
                staff accounts, or create new outlets. Use Menu or Kitchen
                Routing above to manage your assigned outlet.
              </p>
            </div>
          )}
        </div>

        {isOwner ? (
          <aside style={{ display: "grid", gap: 16 }}>
            <CreateOutletForm />
            <CreateStaffForm outlets={outlets} />
          </aside>
        ) : null}
      </div>
    </section>
  );
}
