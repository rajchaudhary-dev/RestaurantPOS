"use client";

import { useActionState } from "react";
import {
  assignItemStationAction,
  createKitchenStationAction,
  renameKitchenStationAction,
  type AdminKitchenState,
} from "./kitchen-actions";

const initial: AdminKitchenState = { error: null, success: null };

function Banner({ state }: { state: AdminKitchenState }) {
  return (
    <>
      {state.error ? <p role="alert">{state.error}</p> : null}
      {state.success ? <p>{state.success}</p> : null}
    </>
  );
}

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
    <form action={action}>
      <h3>Add Kitchen Station</h3>
      <select name="outletId" required>
        {outlets.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      <input name="name" placeholder="e.g. Grill, Bar" required />
      <Banner state={state} />
      <button type="submit" disabled={pending || outlets.length === 0}>
        Add Station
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
    <form action={action}>
      <input type="hidden" name="outletId" value={station.outlet_id} />
      <input type="hidden" name="stationId" value={station.id} />
      <input name="name" defaultValue={station.name} required />
      {station.is_default ? <span> (Default)</span> : null}
      <Banner state={state} />
      <button type="submit" disabled={pending}>
        Rename
      </button>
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
    <form action={action}>
      <h3>Assign Item to Station</h3>
      <input type="hidden" name="outletId" value={outletId} />
      <select name="itemId" required>
        {items.map((i) => (
          <option key={i.id} value={i.id}>
            {i.name}
          </option>
        ))}
      </select>
      <select name="stationId" required>
        {stations.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <Banner state={state} />
      <button
        type="submit"
        disabled={pending || items.length === 0 || stations.length === 0}
      >
        Save Assignment
      </button>
    </form>
  );
}
