"use client";

import { useActionState } from "react";
import { StatusAlert } from "@/shared/ui/status-alert";
import {
  assignItemStationAction,
  createKitchenStationAction,
  renameKitchenStationAction,
  type AdminKitchenState,
} from "./kitchen-actions";

const initial: AdminKitchenState = { error: null, success: null };

export function CreateStationForm({
  outlets,
}: {
  outlets: Array<{ id: string; name: string }>;
}) {
  const [state, action, pending] = useActionState(
    createKitchenStationAction,
    initial
  );
  return (
    <form action={action} className="rp-card-strong">
      <h3 className="rp-h2" style={{ marginBottom: 4 }}>
        Add Kitchen Station
      </h3>
      <p className="rp-muted" style={{ margin: "0 0 12px", fontSize: 12 }}>
        Routes KOT lines to a dedicated prep display
      </p>
      <hr className="rp-divider-dashed" />
      <div className="rp-field">
        <label htmlFor="ks-outlet" className="rp-label">
          Outlet
        </label>
        <select id="ks-outlet" name="outletId" className="rp-select" required>
          {outlets.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field">
        <label htmlFor="ks-name" className="rp-label">
          Station Name
        </label>
        <input
          id="ks-name"
          name="name"
          className="rp-input"
          placeholder="e.g. Grill, Beverage Bar"
          required
        />
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary rp-btn-full"
        disabled={pending || outlets.length === 0}
      >
        {pending ? "Creating..." : "Create Station"}
      </button>
    </form>
  );
}

export function RenameStationForm({
  station,
}: {
  station: { id: string; outlet_id: string; name: string; is_default: boolean };
}) {
  const [state, action, pending] = useActionState(
    renameKitchenStationAction,
    initial
  );
  return (
    <form
      action={action}
      style={{
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        padding: 10,
        display: "grid",
        gap: 6,
      }}
    >
      <input type="hidden" name="outletId" value={station.outlet_id} />
      <input type="hidden" name="stationId" value={station.id} />
      <div className="rp-label-row">
        <label htmlFor={`st-${station.id}`} className="rp-label">
          Station Name
        </label>
        {station.is_default ? (
          <span className="rp-badge">Default</span>
        ) : null}
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <input
          id={`st-${station.id}`}
          name="name"
          defaultValue={station.name}
          className="rp-input rp-input-sm"
          required
        />
        <button
          type="submit"
          className="rp-btn rp-btn-sm"
          disabled={pending}
        >
          {pending ? "Saving..." : "Rename"}
        </button>
      </div>
      <StatusAlert error={state.error} success={state.success} />
    </form>
  );
}

export function AssignItemStationForm({
  outletId,
  items,
  stations,
}: {
  outletId: string;
  items: Array<{ id: string; name: string }>;
  stations: Array<{ id: string; name: string }>;
}) {
  const [state, action, pending] = useActionState(
    assignItemStationAction,
    initial
  );
  return (
    <form
      action={action}
      style={{
        display: "flex",
        gap: 8,
        flexWrap: "wrap",
        alignItems: "flex-end",
        marginBottom: 12,
      }}
    >
      <input type="hidden" name="outletId" value={outletId} />
      <div className="rp-field" style={{ marginBottom: 0, flex: "1 1 180px" }}>
        <label htmlFor={`assign-item-${outletId}`} className="rp-label">
          Menu Item
        </label>
        <select
          id={`assign-item-${outletId}`}
          name="itemId"
          className="rp-select rp-select-sm"
          required
        >
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field" style={{ marginBottom: 0, flex: "1 1 180px" }}>
        <label htmlFor={`assign-st-${outletId}`} className="rp-label">
          Station
        </label>
        <select
          id={`assign-st-${outletId}`}
          name="stationId"
          className="rp-select rp-select-sm"
          required
        >
          {stations.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <button
        type="submit"
        className="rp-btn rp-btn-primary rp-btn-sm"
        disabled={pending || items.length === 0 || stations.length === 0}
      >
        {pending ? "Saving..." : "Save Assignment"}
      </button>
      <div style={{ width: "100%" }}>
        <StatusAlert error={state.error} success={state.success} />
      </div>
    </form>
  );
}
