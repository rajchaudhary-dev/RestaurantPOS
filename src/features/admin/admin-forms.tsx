"use client";

import { useActionState, useState } from "react";
import { EyeIcon, EyeOffIcon } from "@/shared/ui/icons";
import { StatusAlert } from "@/shared/ui/status-alert";
import {
  createOutletAction,
  createStaffAction,
  type AdminActionState,
} from "./actions";
import type { AdminStaffRow } from "./staff-repository";
import { STAFF_ROLES } from "./staff-schema";

const initialState: AdminActionState = { error: null, success: null };

export function CreateOutletForm() {
  const [state, formAction, pending] = useActionState(
    createOutletAction,
    initialState
  );

  return (
    <form action={formAction} className="rp-card-strong">
      <h2 className="rp-h2" style={{ marginBottom: 4 }}>
        Create Outlet
      </h2>
      <p className="rp-muted" style={{ margin: "0 0 12px", fontSize: 12 }}>
        Owner only · Adds a new branch location
      </p>
      <hr className="rp-divider-dashed" />
      <div className="rp-field">
        <label htmlFor="outlet-name" className="rp-label">
          Outlet Name
        </label>
        <input
          id="outlet-name"
          name="name"
          type="text"
          className="rp-input"
          placeholder="e.g. HSR Layout Bistro"
          required
        />
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary rp-btn-full"
        disabled={pending}
      >
        {pending ? "Creating..." : "Create Outlet"}
      </button>
    </form>
  );
}

export function CreateStaffForm({
  outlets,
}: {
  outlets: Array<{ id: string; name: string }>;
}) {
  const [state, formAction, pending] = useActionState(
    createStaffAction,
    initialState
  );
  const [showPw, setShowPw] = useState(false);

  return (
    <form action={formAction} className="rp-card-strong">
      <h2 className="rp-h2" style={{ marginBottom: 4 }}>
        Add Staff Member
      </h2>
      <p className="rp-muted" style={{ margin: "0 0 12px", fontSize: 12 }}>
        Owner only · Assign role and outlet
      </p>
      <hr className="rp-divider-dashed" />
      <div className="rp-field">
        <label htmlFor="staff-email" className="rp-label">
          Staff Email
        </label>
        <input
          id="staff-email"
          name="email"
          type="email"
          className="rp-input"
          placeholder="staff@restaurant.in"
          required
        />
      </div>
      <div className="rp-field">
        <label htmlFor="staff-password" className="rp-label">
          Temporary Password
        </label>
        <div className="rp-input-group">
          <input
            id="staff-password"
            name="password"
            type={showPw ? "text" : "password"}
            className="rp-input"
            minLength={8}
            placeholder="Minimum 8 characters"
            required
          />
          <button
            type="button"
            className="rp-input-addon-btn"
            onClick={() => setShowPw((v) => !v)}
            aria-label={showPw ? "Hide password" : "Show password"}
          >
            {showPw ? <EyeOffIcon size={20} /> : <EyeIcon size={20} />}
          </button>
        </div>
      </div>
      <div className="rp-field">
        <label htmlFor="staff-role" className="rp-label">
          Role
        </label>
        <select
          id="staff-role"
          name="role"
          defaultValue="cashier"
          className="rp-select"
          required
        >
          {STAFF_ROLES.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field">
        <label htmlFor="staff-outlet" className="rp-label">
          Assigned Outlet
        </label>
        <select
          id="staff-outlet"
          name="outletId"
          className="rp-select"
          required
        >
          {outlets.map((outlet) => (
            <option key={outlet.id} value={outlet.id}>
              {outlet.name}
            </option>
          ))}
        </select>
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary rp-btn-full"
        disabled={pending || outlets.length === 0}
      >
        {pending ? "Adding..." : "Add Staff Member"}
      </button>
    </form>
  );
}

export function StaffDirectoryTable({ staff }: { staff: AdminStaffRow[] }) {
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const visible =
    roleFilter === "all"
      ? staff
      : staff.filter((s) => s.role === roleFilter);

  return (
    <section className="rp-card" aria-labelledby="staff-heading">
      <div
        className="rp-label-row"
        style={{ marginBottom: 12, flexWrap: "wrap", gap: 8 }}
      >
        <h2 id="staff-heading" className="rp-h2">
          Team Members ({visible.length})
        </h2>
        <div className="rp-tabs" role="tablist" aria-label="Filter staff by role">
          <button
            type="button"
            role="tab"
            aria-selected={roleFilter === "all"}
            className={`rp-tab ${roleFilter === "all" ? "rp-tab-active" : ""}`}
            onClick={() => setRoleFilter("all")}
          >
            All
          </button>
          {STAFF_ROLES.map((r) => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={roleFilter === r}
              className={`rp-tab ${roleFilter === r ? "rp-tab-active" : ""}`}
              onClick={() => setRoleFilter(r)}
              style={{ textTransform: "capitalize" }}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="rp-muted" style={{ margin: 0 }}>
          No team members match this filter.
        </p>
      ) : (
        <div className="rp-table-wrap">
          <table className="rp-table">
            <thead>
              <tr>
                <th>Staff Account</th>
                <th>Role</th>
                <th>Assigned Outlet</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((member, idx) => (
                <tr key={`${member.email}-${idx}`}>
                  <td>{member.email}</td>
                  <td>
                    <span className="rp-badge">{member.role}</span>
                  </td>
                  <td>{member.outletName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
