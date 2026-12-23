"use client";

import { useActionState } from "react";
import {
  createOutletAction,
  createStaffAction,
  type AdminActionState,
} from "./actions";
import { STAFF_ROLES } from "./staff-schema";

const initialState: AdminActionState = { error: null, success: null };

export function CreateOutletForm() {
  const [state, formAction, pending] = useActionState(
    createOutletAction,
    initialState
  );

  return (
    <form action={formAction}>
      <h3>Add Outlet</h3>
      <div>
        <label htmlFor="outlet-name">Outlet Name</label>
        <input id="outlet-name" name="name" type="text" required />
      </div>
      {state.error ? <p role="alert">{state.error}</p> : null}
      {state.success ? <p>{state.success}</p> : null}
      <button type="submit" disabled={pending}>
        {pending ? "Creating..." : "Create outlet"}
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

  return (
    <form action={formAction}>
      <h3>Add Staff Member</h3>
      <div>
        <label htmlFor="staff-email">Email</label>
        <input id="staff-email" name="email" type="email" required />
      </div>
      <div>
        <label htmlFor="staff-password">Temporary Password</label>
        <input
          id="staff-password"
          name="password"
          type="password"
          minLength={8}
          required
        />
      </div>
      <div>
        <label htmlFor="staff-role">Role</label>
        <select id="staff-role" name="role" defaultValue="cashier" required>
          {STAFF_ROLES.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="staff-outlet">Assigned Outlet</label>
        <select id="staff-outlet" name="outletId" required>
          {outlets.map((outlet) => (
            <option key={outlet.id} value={outlet.id}>
              {outlet.name}
            </option>
          ))}
        </select>
      </div>
      {state.error ? <p role="alert">{state.error}</p> : null}
      {state.success ? <p>{state.success}</p> : null}
      <button type="submit" disabled={pending || outlets.length === 0}>
        {pending ? "Adding..." : "Add staff"}
      </button>
    </form>
  );
}
