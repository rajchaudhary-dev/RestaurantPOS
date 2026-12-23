"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/shared/supabase/client";
import { advanceKotStatusAction, type KitchenActionState } from "./actions";

interface KitchenDisplayProps {
  outletId: string;
  stations: Array<{ id: string; name: string; is_default: boolean }>;
  kots: Array<{
    id: string;
    order_id: string;
    station_id: string;
    kot_number: number;
    status: string;
    created_at: string;
  }>;
  kotLines: Array<{
    id: string;
    kot_id: string;
    name_snapshot: string;
    variant_name_snapshot: string | null;
    modifiers_snapshot: unknown;
    quantity: number;
    notes: string;
    status: string;
    cancel_reason: string | null;
  }>;
  tables: Array<{ id: string; name: string }>;
  orders: Array<{ id: string; table_id: string | null }>;
}

const initial: KitchenActionState = { error: null };

function getElapsedMinutes(createdAt: string, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - Date.parse(createdAt)) / 60000));
}

function formatModifierNames(modifiers: unknown): string {
  if (!Array.isArray(modifiers)) return "";
  return modifiers
    .map((m) =>
      m && typeof m === "object" && "name" in m && typeof m.name === "string"
        ? m.name
        : ""
    )
    .filter(Boolean)
    .join(", ");
}

function getTimerColor(minutes: number): string {
  if (minutes >= 20) return "#dc2626";
  if (minutes >= 10) return "#d97706";
  return "#16a34a";
}

export function KitchenDisplay(props: KitchenDisplayProps) {
  const router = useRouter();
  const [stationFilter, setStationFilter] = useState<string>("all");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [state, action, pending] = useActionState(advanceKotStatusAction, initial);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(`kitchen-${props.outletId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "kots",
          filter: `outlet_id=eq.${props.outletId}`,
        },
        () => router.refresh()
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "kot_lines",
          filter: `outlet_id=eq.${props.outletId}`,
        },
        () => router.refresh()
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          router.refresh();
        }
      });

    const onOnline = () => router.refresh();
    window.addEventListener("online", onOnline);

    return () => {
      window.removeEventListener("online", onOnline);
      void supabase.removeChannel(channel);
    };
  }, [props.outletId, router]);

  const visibleKots =
    stationFilter === "all"
      ? props.kots
      : props.kots.filter((k) => k.station_id === stationFilter);

  return (
    <div>
      <div>
        <label htmlFor="station-filter">Station: </label>
        <select
          id="station-filter"
          value={stationFilter}
          onChange={(e) => setStationFilter(e.target.value)}
        >
          <option value="all">All Stations</option>
          {props.stations.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => router.refresh()}>
          Refresh
        </button>
      </div>

      {state.error ? <p role="alert">{state.error}</p> : null}

      {visibleKots.length === 0 ? <p>No active kitchen tickets.</p> : null}

      <div>
        {visibleKots.map((kot) => {
          const stationName =
            props.stations.find((s) => s.id === kot.station_id)?.name ??
            "Station";
          const order = props.orders.find((o) => o.id === kot.order_id);
          const tableName = order?.table_id
            ? props.tables.find((t) => t.id === order.table_id)?.name ?? "Table"
            : "Takeaway";
          const lines = props.kotLines.filter((l) => l.kot_id === kot.id);
          const mins = getElapsedMinutes(kot.created_at, nowMs);
          const color = getTimerColor(mins);

          return (
            <article key={kot.id} style={{ border: "1px solid #ccc", padding: "12px", margin: "8px 0" }}>
              <header>
                <strong>KOT #{kot.kot_number}</strong> — {stationName} —{" "}
                {tableName} — <span>{kot.status.toUpperCase()}</span>{" "}
                <span style={{ color, fontWeight: "bold" }}>({mins}m)</span>
              </header>

              <ul>
                {lines.map((line) => {
                  const modifierText = formatModifierNames(
                    line.modifiers_snapshot
                  );
                  return (
                    <li key={line.id}>
                      {line.quantity} × {line.name_snapshot}
                      {line.variant_name_snapshot
                        ? ` (${line.variant_name_snapshot})`
                        : ""}
                      {modifierText ? ` [${modifierText}]` : ""}
                      {line.notes ? ` — "${line.notes}"` : ""}
                      {line.status === "cancelled" ? (
                        <strong>
                          {" "}
                          [CANCELLED: {line.cancel_reason ?? "Cancelled"}]
                        </strong>
                      ) : null}
                    </li>
                  );
                })}
              </ul>

              {kot.status === "new" ? (
                <form action={action}>
                  <input type="hidden" name="outletId" value={props.outletId} />
                  <input type="hidden" name="kotId" value={kot.id} />
                  <input type="hidden" name="nextStatus" value="preparing" />
                  <button type="submit" disabled={pending}>
                    Start Preparing
                  </button>
                </form>
              ) : null}

              {kot.status === "preparing" ? (
                <form action={action}>
                  <input type="hidden" name="outletId" value={props.outletId} />
                  <input type="hidden" name="kotId" value={kot.id} />
                  <input type="hidden" name="nextStatus" value="ready" />
                  <button type="submit" disabled={pending}>
                    Mark Ready
                  </button>
                </form>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}
