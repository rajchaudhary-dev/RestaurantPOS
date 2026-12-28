"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/shared/supabase/client";
import { RefreshIcon } from "@/shared/ui/icons";
import { StatusAlert } from "@/shared/ui/status-alert";
import { advanceKotStatusAction, type KitchenActionState } from "./actions";

interface KitchenDisplayProps {
  outletId: string;
  role?: string;
  stations: Array<{ id: string; name: string; is_default: boolean }>;
  kots: Array<{
    id: string;
    order_id: string;
    station_id: string;
    kot_number: number;
    status: string;
    created_at: string;
    ready_at?: string | null;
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

function getElapsedMinutes(createdAt: string, endMs: number): number {
  return Math.max(0, Math.floor((endMs - Date.parse(createdAt)) / 60000));
}

function formatElapsed(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return `${hours}h ${rem}m`;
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

function getTimerBadgeClass(minutes: number): string {
  if (minutes >= 20) return "rp-badge rp-badge-error";
  if (minutes >= 10) return "rp-badge rp-badge-warning";
  return "rp-badge rp-badge-success";
}

export function KitchenDisplay(props: KitchenDisplayProps) {
  const router = useRouter();
  const [stationFilter, setStationFilter] = useState<string>("all");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const storageKey = `rp-dismissed-cancelled-kots:${props.outletId}`;
  const [dismissedCancelledIds, setDismissedCancelledIds] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const raw = window.localStorage.getItem(storageKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed)
        ? new Set(parsed.filter((v): v is string => typeof v === "string"))
        : new Set();
    } catch {
      return new Set();
    }
  });
  const [state, action, pending] = useActionState(
    advanceKotStatusAction,
    initial
  );

  const dismissCancelledKot = (kotId: string) => {
    setDismissedCancelledIds((prev) => {
      const next = new Set(prev);
      next.add(kotId);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify([...next]));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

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

  const visibleKots = props.kots.filter((k) => {
    if (k.status === "cancelled" && dismissedCancelledIds.has(k.id)) {
      return false;
    }
    return stationFilter === "all" || k.station_id === stationFilter;
  });

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <div className="rp-tabs" role="tablist" aria-label="Filter by station">
          <button
            type="button"
            role="tab"
            aria-selected={stationFilter === "all"}
            className={`rp-tab ${
              stationFilter === "all" ? "rp-tab-active" : ""
            }`}
            onClick={() => setStationFilter("all")}
          >
            All Stations
          </button>
          {props.stations.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={stationFilter === s.id}
              className={`rp-tab ${
                stationFilter === s.id ? "rp-tab-active" : ""
              }`}
              onClick={() => setStationFilter(s.id)}
            >
              {s.name}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="rp-btn rp-btn-sm"
          onClick={() => router.refresh()}
        >
          <RefreshIcon size={16} />
          <span>Refresh</span>
        </button>
      </div>

      <StatusAlert error={state.error} />

      {visibleKots.length === 0 ? (
        <div className="rp-card">
          <p className="rp-muted" style={{ margin: 0 }}>
            No active kitchen tickets.
          </p>
        </div>
      ) : null}

      <div className="rp-kot-grid">
        {visibleKots.map((kot) => {
          const stationName =
            props.stations.find((s) => s.id === kot.station_id)?.name ??
            "Station";
          const order = props.orders.find((o) => o.id === kot.order_id);
          const tableName = order?.table_id
            ? props.tables.find((t) => t.id === order.table_id)?.name ?? "Table"
            : "Takeaway";
          const lines = props.kotLines.filter((l) => l.kot_id === kot.id);
          const endMs =
            kot.status === "ready" && kot.ready_at
              ? Date.parse(kot.ready_at)
              : nowMs;
          const mins = getElapsedMinutes(kot.created_at, endMs);
          const isOverdue =
            mins >= 20 && kot.status !== "ready" && kot.status !== "cancelled";
          const isDone = kot.status === "ready" || kot.status === "cancelled";

          return (
            <article
              key={kot.id}
              className={`rp-kot-card ${
                isOverdue
                  ? "rp-kot-card-overdue"
                  : isDone
                    ? "rp-kot-card-ready"
                    : ""
              }`}
            >
              <div>
                <header className="rp-label-row" style={{ marginBottom: 4 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <strong className="rp-mono" style={{ fontSize: 16 }}>
                      KOT #{kot.kot_number}
                    </strong>
                    {kot.status === "ready" ? (
                      <span className="rp-badge rp-badge-success">READY</span>
                    ) : kot.status === "cancelled" ? (
                      <span className="rp-badge rp-badge-error">CANCELLED</span>
                    ) : null}
                  </div>
                  <span className={getTimerBadgeClass(mins)}>
                    {formatElapsed(mins)}
                  </span>
                </header>

                <div className="rp-muted" style={{ fontSize: 12 }}>
                  {tableName} · {stationName}
                </div>

                <hr className="rp-divider-dashed" style={{ margin: "10px 0" }} />

                <ul
                  style={{
                    listStyle: "none",
                    padding: 0,
                    margin: 0,
                    display: "grid",
                    gap: 8,
                  }}
                >
                  {lines.map((line) => {
                    const modifierText = formatModifierNames(
                      line.modifiers_snapshot
                    );
                    const isCancelled = line.status === "cancelled";

                    return (
                      <li
                        key={line.id}
                        style={
                          isCancelled
                            ? {
                                background: "var(--error-bg)",
                                color: "var(--error-ink)",
                                padding: "6px 8px",
                                borderRadius: "var(--radius)",
                              }
                            : undefined
                        }
                      >
                        <div
                          style={{
                            fontWeight: 600,
                            textDecoration: isCancelled
                              ? "line-through"
                              : "none",
                          }}
                        >
                          {line.quantity} × {line.name_snapshot}
                          {line.variant_name_snapshot
                            ? ` (${line.variant_name_snapshot})`
                            : ""}
                        </div>
                        {modifierText ? (
                          <div className="rp-muted" style={{ fontSize: 12 }}>
                            [{modifierText}]
                          </div>
                        ) : null}
                        {line.notes ? (
                          <div className="rp-muted" style={{ fontSize: 12 }}>
                            &ldquo;{line.notes}&rdquo;
                          </div>
                        ) : null}
                        {isCancelled ? (
                          <div
                            className="rp-mono"
                            style={{ fontSize: 11, fontWeight: 700, marginTop: 2 }}
                          >
                            [CANCELLED: {line.cancel_reason ?? "Cancelled"}]
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div>
                {kot.status === "new" ? (
                  <form action={action}>
                    <input
                      type="hidden"
                      name="outletId"
                      value={props.outletId}
                    />
                    <input type="hidden" name="kotId" value={kot.id} />
                    <input
                      type="hidden"
                      name="nextStatus"
                      value="preparing"
                    />
                    <button
                      type="submit"
                      className="rp-btn rp-btn-primary rp-btn-full"
                      disabled={pending}
                    >
                      {pending ? "Updating..." : "Start Preparing"}
                    </button>
                  </form>
                ) : null}

                {kot.status === "preparing" ? (
                  <form action={action}>
                    <input
                      type="hidden"
                      name="outletId"
                      value={props.outletId}
                    />
                    <input type="hidden" name="kotId" value={kot.id} />
                    <input type="hidden" name="nextStatus" value="ready" />
                    <button
                      type="submit"
                      className="rp-btn rp-btn-success rp-btn-full"
                      disabled={pending}
                    >
                      {pending ? "Updating..." : "Mark Ready"}
                    </button>
                  </form>
                ) : null}

                {kot.status === "ready" ? (
                  props.role && props.role !== "kitchen" ? (
                    <form action={action}>
                      <input
                        type="hidden"
                        name="outletId"
                        value={props.outletId}
                      />
                      <input type="hidden" name="kotId" value={kot.id} />
                      <input type="hidden" name="nextStatus" value="served" />
                      <button
                        type="submit"
                        className="rp-btn rp-btn-primary rp-btn-full"
                        disabled={pending}
                      >
                        {pending ? "Updating..." : "Mark Served"}
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      className="rp-btn rp-btn-full"
                      disabled
                    >
                      Ready for Pickup
                    </button>
                  )
                ) : null}

                {kot.status === "cancelled" ? (
                  <button
                    type="button"
                    className="rp-btn rp-btn-sm rp-btn-full"
                    onClick={() => dismissCancelledKot(kot.id)}
                  >
                    Got it
                  </button>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
