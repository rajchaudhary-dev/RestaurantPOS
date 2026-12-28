"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatPaise, formatPaiseToRupeesInput } from "@/shared/money/units";
import { createSupabaseBrowserClient } from "@/shared/supabase/client";
import {
  CheckCircleIcon,
  ErrorIcon,
  SearchIcon,
  ShoppingBagIcon,
} from "@/shared/ui/icons";
import { VegDot } from "@/shared/ui/veg-dot";
import {
  addOrderLineAction,
  applyDiscountAction,
  cancelKotLineAction,
  createFloorTableAction,
  createOrderAction,
  generateBillAction,
  markKotServedAction,
  recordPaymentAction,
  removeOrderLineAction,
  sendToKitchenAction,
  transferOrderTableAction,
  updateOrderLineQtyAction,
  voidOrderOrBillAction,
  type PosActionState,
} from "./actions";

const initialState: PosActionState = { error: null, success: null };

interface PosMenuItem {
  id: string;
  category_id?: string;
  name: string;
  is_veg?: boolean;
  effectivePricePaise: number;
  isAvailable: boolean;
  variants: Array<{ id: string; name: string; effectivePricePaise: number }>;
  modifierGroups: Array<{
    id: string;
    name: string;
    min_select: number;
    max_select: number;
    modifiers: Array<{
      id: string;
      name: string;
      price_delta_paise: number;
      is_available: boolean;
    }>;
  }>;
}

interface PosCombo {
  id: string;
  name: string;
  price_paise: number;
  isAvailable: boolean;
  items?: Array<{ item_id: string; itemName?: string }>;
}

interface PosWorkspaceProps {
  outletId: string;
  role: string;
  tables: Array<{ id: string; name: string; capacity: number; status: string }>;
  orders: Array<{
    id: string;
    table_id: string | null;
    status: string;
    notes: string;
  }>;
  orderLines: Array<{
    id: string;
    order_id: string;
    name_snapshot: string;
    variant_name_snapshot: string | null;
    unit_price_paise: number;
    quantity: number;
    notes: string;
    kot_sent_at: string | null;
    status: string;
    cancel_reason: string | null;
  }>;
  kots?: Array<{
    id: string;
    order_id: string;
    kot_number: number;
    status: string;
  }>;
  bills: Array<{
    id: string;
    order_id: string;
    bill_number: number;
    subtotal_paise: number;
    discount_paise: number;
    discount_reason: string | null;
    cgst_paise: number;
    sgst_paise: number;
    total_paise: number;
    status: string;
  }>;
  payments: Array<{
    id: string;
    bill_id: string;
    method: string;
    amount_paise: number;
  }>;
  categories?: Array<{ id: string; name: string }>;
  items: PosMenuItem[];
  combos: PosCombo[];
}

type DialogTarget =
  | { kind: "item"; item: PosMenuItem }
  | { kind: "combo"; combo: PosCombo }
  | null;

function ItemOptionsDialog({
  target,
  matchingCombos,
  pending,
  onClose,
  onSubmit,
}: {
  target: DialogTarget;
  matchingCombos: PosCombo[];
  pending: boolean;
  onClose: () => void;
  onSubmit: (formData: FormData) => Promise<boolean>;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (target) {
      if (!el.open) {
        if (typeof el.showModal === "function") {
          el.showModal();
        } else {
          el.setAttribute("open", "");
        }
      }
    } else if (el.open) {
      if (typeof el.close === "function") {
        el.close();
      } else {
        el.removeAttribute("open");
      }
    }
  }, [target]);

  if (!target) return null;

  const title = target.kind === "item" ? target.item.name : target.combo.name;

  return (
    <dialog
      ref={ref}
      className="rp-dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="rp-dialog-header">
        <h2 className="rp-h2">{title}</h2>
        <button
          type="button"
          className="rp-btn rp-btn-sm"
          onClick={onClose}
          aria-label="Close dialog"
        >
          Close
        </button>
      </div>
      <div className="rp-dialog-body">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const ok = await onSubmit(fd);
            if (ok) onClose();
          }}
          style={{ display: "grid", gap: 12 }}
        >
          {target.kind === "item" ? (
            <input type="hidden" name="itemId" value={target.item.id} />
          ) : (
            <input type="hidden" name="comboId" value={target.combo.id} />
          )}

          {target.kind === "item" && target.item.variants.length > 0 ? (
            <div className="rp-field" style={{ marginBottom: 0 }}>
              <label htmlFor="dlg-variant" className="rp-label">
                Variant
              </label>
              <select
                id="dlg-variant"
                name="variantId"
                className="rp-select"
                required
              >
                {target.item.variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({formatPaise(v.effectivePricePaise)})
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {target.kind === "item"
            ? target.item.modifierGroups.map((group) => (
                <fieldset
                  key={group.id}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius)",
                    padding: 10,
                    margin: 0,
                  }}
                >
                  <legend
                    style={{ fontSize: 13, fontWeight: 600, padding: "0 4px" }}
                  >
                    {group.name} (min {group.min_select}, max {group.max_select})
                  </legend>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                    {group.modifiers.map((m) => (
                      <label
                        key={m.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 14,
                        }}
                      >
                        <input
                          type="checkbox"
                          name="modifierIds"
                          value={m.id}
                          disabled={!m.is_available}
                        />
                        {m.name} (+{formatPaise(m.price_delta_paise)})
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))
            : null}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "90px minmax(0, 1fr)",
              gap: 10,
            }}
          >
            <div className="rp-field" style={{ marginBottom: 0 }}>
              <label htmlFor="dlg-qty" className="rp-label">
                Quantity
              </label>
              <input
                id="dlg-qty"
                name="quantity"
                type="number"
                min={1}
                defaultValue={1}
                className="rp-input rp-mono"
                required
              />
            </div>
            <div className="rp-field" style={{ marginBottom: 0 }}>
              <label htmlFor="dlg-notes" className="rp-label">
                Notes
              </label>
              <input
                id="dlg-notes"
                name="notes"
                maxLength={300}
                className="rp-input"
                placeholder="e.g. Less spicy"
              />
            </div>
          </div>

          <button
            type="submit"
            className="rp-btn rp-btn-primary rp-btn-full"
            disabled={pending}
          >
            {pending ? "Adding..." : "Add to Order"}
          </button>

          {target.kind === "item" && matchingCombos.length > 0 ? (
            <div
              style={{
                borderTop: "1px dashed var(--border)",
                paddingTop: 10,
                display: "grid",
                gap: 6,
              }}
            >
              {matchingCombos.map((combo) => (
                <button
                  key={combo.id}
                  type="button"
                  className="rp-btn rp-btn-sm"
                  disabled={pending}
                  onClick={async () => {
                    const fd = new FormData();
                    fd.set("comboId", combo.id);
                    fd.set("quantity", "1");
                    fd.set("notes", "");
                    const ok = await onSubmit(fd);
                    if (ok) onClose();
                  }}
                >
                  Also in {combo.name}, {formatPaise(combo.price_paise)}
                </button>
              ))}
            </div>
          ) : null}
        </form>
      </div>
    </dialog>
  );
}

type ToastState = {
  id: number;
  kind: "success" | "error";
  message: string;
} | null;

type TargetState =
  | { kind: "table"; tableId: string }
  | { kind: "takeaway"; takeawayOrderId: string | "__new__" | null };

export function PosWorkspace(props: PosWorkspaceProps) {
  const router = useRouter();
  const canManage = props.role === "owner" || props.role === "manager";
  const canTakePayment = canManage || props.role === "cashier";

  // Single toast for latest feedback
  const [toast, setToast] = useState<ToastState>(null);

  useEffect(() => {
    if (!toast || toast.kind !== "success") return;
    const timer = setTimeout(() => {
      setToast(null);
    }, 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const pushToast = (res: PosActionState) => {
    if (res.error) {
      const msg = res.error;
      setToast((prev) => ({ id: (prev?.id ?? 0) + 1, kind: "error", message: msg }));
    } else if (res.success) {
      const msg = res.success;
      setToast((prev) => ({ id: (prev?.id ?? 0) + 1, kind: "success", message: msg }));
    }
  };

  // Stable idempotency keys: only rotate after a confirmed success so retries keep the same key.
  const [payKey, setPayKey] = useState(() => crypto.randomUUID());
  const [kotKey, setKotKey] = useState(() => crypto.randomUUID());

  const runWithToast =
    (fn: (prev: PosActionState, fd: FormData) => Promise<PosActionState>) =>
    async (prev: PosActionState, fd: FormData): Promise<PosActionState> => {
      setToast(null);
      const res = await fn(prev, fd);
      pushToast(res);
      return res;
    };

  const [, tableAction, tablePending] = useActionState(
    runWithToast(createFloorTableAction),
    initialState
  );
  const [, qtyAction, qtyPending] = useActionState(
    runWithToast(updateOrderLineQtyAction),
    initialState
  );
  const [, removeAction, removePending] = useActionState(
    runWithToast(removeOrderLineAction),
    initialState
  );
  const [, transferAction, transferPending] = useActionState(
    runWithToast(transferOrderTableAction),
    initialState
  );
  const [, billAction, billPending] = useActionState(
    runWithToast(generateBillAction),
    initialState
  );
  const [, discountAction, discountPending] = useActionState(
    runWithToast(applyDiscountAction),
    initialState
  );
  const [, paymentAction, paymentPending] = useActionState(
    async (prev: PosActionState, fd: FormData) => {
      setToast(null);
      const res = await recordPaymentAction(prev, fd);
      if (res.success) setPayKey(crypto.randomUUID());
      pushToast(res);
      return res;
    },
    initialState
  );
  const [, voidAction, voidPending] = useActionState(
    runWithToast(voidOrderOrBillAction),
    initialState
  );
  const [, sendKotAction, sendKotPending] = useActionState(
    async (prev: PosActionState, fd: FormData) => {
      setToast(null);
      const res = await sendToKitchenAction(prev, fd);
      if (res.success) setKotKey(crypto.randomUUID());
      pushToast(res);
      return res;
    },
    initialState
  );
  const [, cancelLineAction, cancelLinePending] = useActionState(
    runWithToast(cancelKotLineAction),
    initialState
  );
  const [, serveKotAction, serveKotPending] = useActionState(
    runWithToast(markKotServedAction),
    initialState
  );

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(`pos-kots-${props.outletId}`)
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
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [props.outletId, router]);

  // Rapid-tap lock & dialog state for adding items
  const addingRef = useRef(false);
  const [isAdding, setIsAdding] = useState(false);
  const [dialogTarget, setDialogTarget] = useState<DialogTarget>(null);

  // Table / Takeaway selection & filter state
  const [target, setTarget] = useState<TargetState>(() =>
    props.tables.length > 0
      ? { kind: "table", tableId: props.tables[0]!.id }
      : {
          kind: "takeaway",
          takeawayOrderId:
            props.orders.find((o) => o.table_id === null)?.id ?? null,
        }
  );
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [menuQuery, setMenuQuery] = useState<string>("");
  const [mobilePane, setMobilePane] = useState<"menu" | "order">("menu");
  const [showAddTable, setShowAddTable] = useState(false);
  const [confirmPanel, setConfirmPanel] = useState<
    | { kind: "void"; orderId: string }
    | { kind: "discount"; billId: string; subtotalPaise: number }
    | { kind: "cancel-line"; orderLineId: string; name: string }
    | null
  >(null);

  const anyMoneyPending =
    billPending || discountPending || paymentPending || voidPending;

  const availableTables = props.tables.filter((t) => t.status === "available");
  const takeawayOrders = props.orders.filter((o) => o.table_id === null);

  const selectedTable =
    target.kind === "table"
      ? props.tables.find((t) => t.id === target.tableId) ?? null
      : null;

  const activeOrder =
    target.kind === "table"
      ? props.orders.find((o) => o.table_id === target.tableId) ?? null
      : target.takeawayOrderId === "__new__"
        ? null
        : (target.takeawayOrderId
            ? takeawayOrders.find((o) => o.id === target.takeawayOrderId)
            : null) ??
          takeawayOrders[0] ??
          null;

  const activeOrderIsBilled = activeOrder?.status === "billed";

  async function handleAddPayload(fd: FormData): Promise<boolean> {
    if (addingRef.current) return false;
    if (activeOrderIsBilled) {
      pushToast({
        error: "Order is billed — settle or void the bill before adding items.",
        success: null,
      });
      return false;
    }

    addingRef.current = true;
    setIsAdding(true);
    setToast(null);
    try {
      fd.set("outletId", props.outletId);
      if (activeOrder && activeOrder.status === "open") {
        fd.set("orderId", activeOrder.id);
        const res = await addOrderLineAction(initialState, fd);
        pushToast(res);
        if (res.success) router.refresh();
        return Boolean(res.success);
      }

      fd.set("tableId", target.kind === "table" ? target.tableId : "");
      fd.set("idempotencyKey", crypto.randomUUID());
      const res = await createOrderAction(initialState, fd);
      pushToast(res);
      if (res.success || res.error?.includes("Another device")) {
        router.refresh();
      }
      return Boolean(res.success);
    } finally {
      addingRef.current = false;
      setIsAdding(false);
    }
  }

  const orderSubtotal = (orderId: string) =>
    props.orderLines
      .filter((l) => l.order_id === orderId && l.status === "active")
      .reduce((sum, l) => sum + l.unit_price_paise * l.quantity, 0);

  const normalizedQuery = menuQuery.trim().toLowerCase();
  const filteredItems = props.items.filter((item) => {
    if (
      categoryFilter !== "all" &&
      categoryFilter !== "combos" &&
      item.category_id !== categoryFilter
    ) {
      return false;
    }
    if (categoryFilter === "combos") return false;
    if (normalizedQuery && !item.name.toLowerCase().includes(normalizedQuery)) {
      return false;
    }
    return true;
  });

  const filteredCombos =
    categoryFilter === "all" || categoryFilter === "combos"
      ? props.combos.filter(
          (c) =>
            !normalizedQuery || c.name.toLowerCase().includes(normalizedQuery)
        )
      : [];

  const occupiedCount = props.tables.filter(
    (t) => t.status === "occupied"
  ).length;
  const availableCount = availableTables.length;

  const activeOrderLines = activeOrder
    ? props.orderLines.filter((l) => l.order_id === activeOrder.id)
    : [];
  const activeUnsentCount = activeOrderLines.filter(
    (l) => l.status === "active" && !l.kot_sent_at
  ).length;
  const activeBill = activeOrder
    ? props.bills.find((b) => b.order_id === activeOrder.id) ?? null
    : null;
  const activeBillPayments = activeBill
    ? props.payments.filter((p) => p.bill_id === activeBill.id)
    : [];
  const activePaidPaise = activeBillPayments.reduce(
    (sum, p) => sum + p.amount_paise,
    0
  );

  return (
    <div>
      {/* Mobile Waiter Pane Switcher */}
      <div
        className="rp-tabs rp-mobile-only"
        style={{ marginBottom: 12 }}
        role="tablist"
        aria-label="POS view"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === "menu"}
          className={`rp-tab ${mobilePane === "menu" ? "rp-tab-active" : ""}`}
          style={{ flex: 1 }}
          onClick={() => setMobilePane("menu")}
        >
          Add Items
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === "order"}
          className={`rp-tab ${mobilePane === "order" ? "rp-tab-active" : ""}`}
          style={{ flex: 1 }}
          onClick={() => setMobilePane("order")}
        >
          Order ({activeOrder ? activeOrderLines.length : 0})
        </button>
      </div>

      <div className="rp-pos-layout">
        {/* LEFT COLUMN: Floor Tables + Menu Catalog */}
        <div
          className={
            mobilePane === "order" ? "rp-pos-pane-hidden-mobile" : undefined
          }
          style={{ display: "grid", gap: 16 }}
        >
          {/* Floor Tables */}
          <section className="rp-card" aria-labelledby="tables-heading">
            <div className="rp-label-row" style={{ marginBottom: 10 }}>
              <h2 id="tables-heading" className="rp-h2">
                Floor Tables
              </h2>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span className="rp-muted rp-mono">
                  {occupiedCount} occupied · {availableCount} available
                </span>
                {canManage ? (
                  <button
                    type="button"
                    className="rp-btn rp-btn-sm"
                    onClick={() => setShowAddTable((s) => !s)}
                  >
                    {showAddTable ? "Close" : "+ Table"}
                  </button>
                ) : null}
              </div>
            </div>

            {props.tables.length === 0 ? (
              <p className="rp-muted" style={{ margin: "0 0 8px" }}>
                No floor tables configured yet. You can still create Takeaway
                orders.
              </p>
            ) : null}

            <div className="rp-pos-tables">
              {props.tables.map((t) => {
                const tableOrder = props.orders.find((o) => o.table_id === t.id);
                const hasReadyKot = Boolean(
                  tableOrder &&
                    (props.kots ?? []).some(
                      (k) => k.order_id === tableOrder.id && k.status === "ready"
                    )
                );
                const isSelected =
                  target.kind === "table" && target.tableId === t.id;
                const sub = tableOrder ? orderSubtotal(tableOrder.id) : 0;

                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`rp-table-tile ${
                      isSelected ? "rp-table-tile-active" : ""
                    }`}
                    onClick={() => {
                      setTarget({ kind: "table", tableId: t.id });
                      setConfirmPanel(null);
                    }}
                  >
                    <div className="rp-label-row" style={{ width: "100%" }}>
                      <strong>{t.name}</strong>
                      <span className="rp-mono" style={{ fontSize: 11 }}>
                        {hasReadyKot ? "Ready" : `${t.capacity}p`}
                      </span>
                    </div>
                    <span
                      className="rp-mono"
                      style={{
                        fontSize: 12,
                        color: isSelected
                          ? "inherit"
                          : tableOrder
                            ? "var(--ink)"
                            : "var(--success)",
                      }}
                    >
                      {tableOrder ? formatPaise(sub) : "Available"}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                className={`rp-table-tile rp-table-tile-takeaway ${
                  target.kind === "takeaway" ? "rp-table-tile-active" : ""
                }`}
                onClick={() => {
                  setTarget({
                    kind: "takeaway",
                    takeawayOrderId: takeawayOrders[0]?.id ?? null,
                  });
                  setConfirmPanel(null);
                }}
              >
                <div className="rp-label-row" style={{ width: "100%" }}>
                  <strong>Takeaway</strong>
                  <ShoppingBagIcon size={16} />
                </div>
                <span className="rp-muted" style={{ fontSize: 12 }}>
                  Counter
                </span>
              </button>
            </div>

            {canManage && showAddTable ? (
              <form
                action={tableAction}
                style={{
                  marginTop: 12,
                  paddingTop: 12,
                  borderTop: "1px dashed var(--border)",
                  display: "flex",
                  gap: 8,
                  flexWrap: "wrap",
                  alignItems: "flex-end",
                }}
              >
                <input type="hidden" name="outletId" value={props.outletId} />
                <div className="rp-field" style={{ marginBottom: 0, flex: "1 1 140px" }}>
                  <label htmlFor="tbl-name" className="rp-label">
                    New Table
                  </label>
                  <input
                    id="tbl-name"
                    name="name"
                    className="rp-input rp-input-sm"
                    placeholder="T-06"
                    required
                  />
                </div>
                <div className="rp-field" style={{ marginBottom: 0, width: 90 }}>
                  <label htmlFor="tbl-cap" className="rp-label">
                    Capacity
                  </label>
                  <input
                    id="tbl-cap"
                    name="capacity"
                    type="number"
                    min={1}
                    max={50}
                    defaultValue={4}
                    className="rp-input rp-input-sm rp-mono"
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="rp-btn rp-btn-primary rp-btn-sm"
                  disabled={tablePending}
                >
                  {tablePending ? "Adding..." : "Add Table"}
                </button>
              </form>
            ) : null}
          </section>

          {/* Menu Catalog */}
          <section className="rp-card" aria-labelledby="menu-catalog-heading">
            <h2 id="menu-catalog-heading" className="rp-sr-only">
              Menu Catalog
            </h2>
            {activeOrderIsBilled ? (
              <div
                className="rp-alert rp-alert-error"
                style={{ marginBottom: 12 }}
                role="note"
              >
                <span>
                  Order is billed — settle or void the bill before adding items.
                </span>
              </div>
            ) : null}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
                marginBottom: 12,
              }}
            >
              <div className="rp-tabs" role="tablist" aria-label="Menu categories">
                <button
                  type="button"
                  role="tab"
                  aria-selected={categoryFilter === "all"}
                  className={`rp-tab ${
                    categoryFilter === "all" ? "rp-tab-active" : ""
                  }`}
                  onClick={() => setCategoryFilter("all")}
                >
                  All
                </button>
                {(props.categories ?? []).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={categoryFilter === cat.id}
                    className={`rp-tab ${
                      categoryFilter === cat.id ? "rp-tab-active" : ""
                    }`}
                    onClick={() => setCategoryFilter(cat.id)}
                  >
                    {cat.name}
                  </button>
                ))}
                {props.combos.length > 0 ? (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={categoryFilter === "combos"}
                    className={`rp-tab ${
                      categoryFilter === "combos" ? "rp-tab-active" : ""
                    }`}
                    onClick={() => setCategoryFilter("combos")}
                  >
                    Combos
                  </button>
                ) : null}
              </div>

              <div style={{ flex: "1 1 200px", maxWidth: 240, position: "relative", display: "flex", alignItems: "center" }}>
                <label htmlFor="pos-menu-search" className="rp-sr-only">
                  Filter menu
                </label>
                <span
                  style={{
                    position: "absolute",
                    left: 10,
                    display: "inline-flex",
                    color: "var(--ink-muted)",
                    pointerEvents: "none",
                  }}
                >
                  <SearchIcon size={16} />
                </span>
                <input
                  id="pos-menu-search"
                  type="search"
                  className="rp-input rp-input-sm"
                  style={{ paddingLeft: 32 }}
                  placeholder="Filter menu..."
                  value={menuQuery}
                  onChange={(e) => setMenuQuery(e.target.value)}
                />
              </div>
            </div>

            {filteredItems.length === 0 && filteredCombos.length === 0 ? (
              <p className="rp-muted" style={{ margin: 0 }}>
                No matching menu items.
              </p>
            ) : (
              <div className="rp-menu-grid">
                {filteredItems.map((item) => {
                  const hasChoices =
                    item.variants.length > 0 || item.modifierGroups.length > 0;
                  const matchingCombos = props.combos.filter(
                    (c) =>
                      c.isAvailable &&
                      c.items?.some((ci) => ci.item_id === item.id)
                  );
                  return (
                    <div
                      key={item.id}
                      className={`rp-menu-card ${
                        !item.isAvailable ? "rp-menu-card-disabled" : ""
                      }`}
                    >
                      <div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            marginBottom: 4,
                          }}
                        >
                          <VegDot isVeg={item.is_veg ?? true} />
                          <strong>{item.name}</strong>
                        </div>
                        <span className="rp-muted" style={{ fontSize: 12 }}>
                          {item.variants.length > 0
                            ? `${item.variants.length} variants`
                            : "Standard"}
                          {item.modifierGroups.length > 0
                            ? ` · ${item.modifierGroups.length} mod group(s)`
                            : ""}
                        </span>
                        {!hasChoices && matchingCombos.length > 0 ? (
                          <div style={{ marginTop: 4, display: "grid", gap: 2 }}>
                            {matchingCombos.map((combo) => (
                              <button
                                key={combo.id}
                                type="button"
                                disabled={isAdding || activeOrderIsBilled}
                                onClick={() => {
                                  const fd = new FormData();
                                  fd.set("comboId", combo.id);
                                  fd.set("quantity", "1");
                                  fd.set("notes", "");
                                  void handleAddPayload(fd);
                                }}
                                style={{
                                  background: "none",
                                  border: 0,
                                  padding: 0,
                                  textAlign: "left",
                                  fontSize: 12,
                                  color: "var(--ink-muted)",
                                  textDecoration: "underline",
                                  cursor: "pointer",
                                }}
                              >
                                Also in {combo.name}, {formatPaise(combo.price_paise)}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                      <div className="rp-label-row" style={{ gap: 6 }}>
                        <span className="rp-mono" style={{ fontWeight: 700 }}>
                          {formatPaise(item.effectivePricePaise)}
                        </span>
                        <div style={{ display: "flex", gap: 4 }}>
                          <button
                            type="button"
                            className="rp-btn rp-btn-sm"
                            disabled={!item.isAvailable || isAdding || activeOrderIsBilled}
                            onClick={() =>
                              setDialogTarget({ kind: "item", item })
                            }
                          >
                            Note
                          </button>
                          <button
                            type="button"
                            className="rp-btn rp-btn-sm"
                            disabled={!item.isAvailable || isAdding || activeOrderIsBilled}
                            onClick={() => {
                              if (hasChoices) {
                                setDialogTarget({ kind: "item", item });
                              } else {
                                const fd = new FormData();
                                fd.set("itemId", item.id);
                                fd.set("quantity", "1");
                                fd.set("notes", "");
                                void handleAddPayload(fd);
                              }
                            }}
                          >
                            {!item.isAvailable
                              ? "86'd"
                              : hasChoices
                                ? "Select"
                                : "+ Add"}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {filteredCombos.map((combo) => (
                  <div
                    key={combo.id}
                    className={`rp-menu-card ${
                      !combo.isAvailable ? "rp-menu-card-disabled" : ""
                    }`}
                  >
                    <div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          marginBottom: 4,
                        }}
                      >
                        <span className="rp-badge">Combo</span>
                        <strong>{combo.name}</strong>
                      </div>
                    </div>
                    <div className="rp-label-row" style={{ gap: 6 }}>
                      <span className="rp-mono" style={{ fontWeight: 700 }}>
                        {formatPaise(combo.price_paise)}
                      </span>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button
                          type="button"
                          className="rp-btn rp-btn-sm"
                          disabled={!combo.isAvailable || isAdding || activeOrderIsBilled}
                          onClick={() =>
                            setDialogTarget({ kind: "combo", combo })
                          }
                        >
                          Note
                        </button>
                        <button
                          type="button"
                          className="rp-btn rp-btn-sm"
                          disabled={!combo.isAvailable || isAdding || activeOrderIsBilled}
                          onClick={() => {
                            const fd = new FormData();
                            fd.set("comboId", combo.id);
                            fd.set("quantity", "1");
                            fd.set("notes", "");
                            void handleAddPayload(fd);
                          }}
                        >
                          {combo.isAvailable ? "+ Add" : "86'd"}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Order & Bill Ledger */}
        <aside
          className={`rp-card-strong rp-ledger ${
            mobilePane === "menu" ? "rp-pos-pane-hidden-mobile" : ""
          }`}
          aria-label="Order and billing ledger"
        >
          {/* Takeaway order switcher (when Takeaway is selected) */}
          {target.kind === "takeaway" && takeawayOrders.length > 0 ? (
            <div style={{ marginBottom: 12 }}>
              <div className="rp-label-row" style={{ marginBottom: 6 }}>
                <span className="rp-label">
                  Takeaway Orders ({takeawayOrders.length})
                </span>
                <button
                  type="button"
                  className="rp-btn rp-btn-sm"
                  onClick={() => {
                    setTarget({ kind: "takeaway", takeawayOrderId: "__new__" });
                    setConfirmPanel(null);
                  }}
                >
                  + New Takeaway
                </button>
              </div>
              <div className="rp-tabs">
                {takeawayOrders.map((ord, idx) => (
                  <button
                    key={ord.id}
                    type="button"
                    className={`rp-tab ${
                      activeOrder?.id === ord.id ? "rp-tab-active" : ""
                    }`}
                    onClick={() => {
                      setTarget({ kind: "takeaway", takeawayOrderId: ord.id });
                      setConfirmPanel(null);
                    }}
                  >
                    Takeaway #{idx + 1} ({ord.status})
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Single Toast for latest feedback */}
          {toast ? (
            <div
              key={toast.id}
              role={toast.kind === "error" ? "alert" : "status"}
              aria-live={toast.kind === "error" ? "assertive" : "polite"}
              className={`rp-alert ${
                toast.kind === "error" ? "rp-alert-error" : "rp-alert-success"
              }`}
              style={{
                marginBottom: 12,
                justifyContent: "space-between",
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                {toast.kind === "error" ? (
                  <ErrorIcon size={18} />
                ) : (
                  <CheckCircleIcon size={18} />
                )}
                <span>{toast.message}</span>
              </span>
              {toast.kind === "error" ? (
                <button
                  type="button"
                  className="rp-btn rp-btn-sm"
                  onClick={() => setToast(null)}
                >
                  Dismiss
                </button>
              ) : null}
            </div>
          ) : null}

          {/* EMPTY STATE (when selected table or takeaway has no active order) */}
          {!activeOrder ? (
            <div style={{ display: "grid", gap: 10 }}>
              <h2 className="rp-h2">
                {selectedTable ? selectedTable.name : "Takeaway"}
              </h2>
              <p className="rp-muted" style={{ margin: 0 }}>
                {selectedTable
                  ? `${selectedTable.name} is available — tap any menu item to start an order.`
                  : "No active takeaway order — tap any menu item to start one."}
              </p>
            </div>
          ) : (
            /* ACTIVE ORDER & BILL LEDGER */
            <div style={{ display: "grid", gap: 12 }}>
              <div className="rp-label-row">
                <div>
                  <h2 className="rp-h2" style={{ display: "inline", marginRight: 8 }}>
                    {props.tables.find((t) => t.id === activeOrder.table_id)
                      ?.name ?? "Takeaway"}
                  </h2>
                  <span
                    className={`rp-badge ${
                      activeOrder.status === "open"
                        ? "rp-badge-success"
                        : "rp-badge-warning"
                    }`}
                  >
                    {activeOrder.status}
                  </span>
                </div>

                {activeOrder.status === "open" && availableTables.length > 0 ? (
                  <form
                    action={transferAction}
                    style={{ display: "flex", gap: 4, alignItems: "center" }}
                  >
                    <input
                      type="hidden"
                      name="outletId"
                      value={props.outletId}
                    />
                    <input
                      type="hidden"
                      name="orderId"
                      value={activeOrder.id}
                    />
                    <label htmlFor="xfer-table" className="rp-sr-only">
                      Transfer to table
                    </label>
                    <select
                      id="xfer-table"
                      name="targetTableId"
                      className="rp-select rp-select-sm"
                      required
                      style={{ width: "auto" }}
                    >
                      {availableTables.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="rp-btn rp-btn-sm"
                      disabled={transferPending}
                    >
                      Transfer
                    </button>
                  </form>
                ) : null}
              </div>

              <hr className="rp-divider-dashed" style={{ margin: "2px 0" }} />

              {/* Kitchen Ticket Statuses & Mark Served */}
              {(() => {
                const orderKots = (props.kots ?? []).filter(
                  (k) => k.order_id === activeOrder.id
                );
                if (orderKots.length === 0) return null;
                return (
                  <div style={{ display: "grid", gap: 6 }}>
                    {orderKots.map((kot) => (
                      <div
                        key={kot.id}
                        className="rp-label-row"
                        style={{ gap: 8, flexWrap: "wrap" }}
                      >
                        <span
                          className={`rp-badge ${
                            kot.status === "ready"
                              ? "rp-badge-success"
                              : "rp-badge-warning"
                          }`}
                        >
                          KOT #{kot.kot_number} {kot.status.toUpperCase()}
                        </span>
                        {kot.status === "ready" ? (
                          <form action={serveKotAction}>
                            <input
                              type="hidden"
                              name="outletId"
                              value={props.outletId}
                            />
                            <input type="hidden" name="kotId" value={kot.id} />
                            <button
                              type="submit"
                              className="rp-btn rp-btn-primary rp-btn-sm"
                              disabled={serveKotPending}
                            >
                              {serveKotPending ? "Serving..." : "Mark Served"}
                            </button>
                          </form>
                        ) : null}
                      </div>
                    ))}
                  </div>
                );
              })()}

              {/* Order Lines */}
              <ul
                style={{
                  listStyle: "none",
                  padding: 0,
                  margin: 0,
                  display: "grid",
                  gap: 10,
                }}
              >
                {activeOrderLines.map((line) => (
                  <li
                    key={line.id}
                    style={{
                      borderBottom: "1px solid var(--surface-mid)",
                      paddingBottom: 8,
                    }}
                  >
                    <div className="rp-label-row">
                      <div>
                        <span
                          className={`rp-badge ${
                            line.status === "cancelled"
                              ? "rp-badge-error"
                              : line.kot_sent_at
                                ? "rp-badge-neutral"
                                : "rp-badge-warning"
                          }`}
                          style={{ marginRight: 6 }}
                        >
                          {line.status === "cancelled"
                            ? "CANCELLED"
                            : line.kot_sent_at
                              ? "SENT"
                              : "UNSENT"}
                        </span>
                        <strong>
                          {line.quantity} × {line.name_snapshot}
                        </strong>
                        {line.variant_name_snapshot
                          ? ` (${line.variant_name_snapshot})`
                          : ""}
                      </div>
                      <span className="rp-mono" style={{ fontWeight: 600 }}>
                        {formatPaise(line.unit_price_paise * line.quantity)}
                      </span>
                    </div>

                    {line.notes ? (
                      <div className="rp-muted" style={{ fontSize: 12 }}>
                        Note: &ldquo;{line.notes}&rdquo;
                      </div>
                    ) : null}
                    {line.status === "cancelled" && line.cancel_reason ? (
                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--error-ink)",
                          marginTop: 2,
                        }}
                      >
                        Reason: {line.cancel_reason}
                      </div>
                    ) : null}

                    {/* Unsent line qty/remove */}
                    {activeOrder.status === "open" &&
                    line.status === "active" &&
                    !line.kot_sent_at ? (
                      <div
                        style={{
                          display: "flex",
                          gap: 6,
                          marginTop: 6,
                          alignItems: "center",
                        }}
                      >
                        <form
                          action={qtyAction}
                          style={{ display: "flex", gap: 4, alignItems: "center" }}
                        >
                          <input
                            type="hidden"
                            name="outletId"
                            value={props.outletId}
                          />
                          <input
                            type="hidden"
                            name="orderId"
                            value={activeOrder.id}
                          />
                          <input type="hidden" name="lineId" value={line.id} />
                          <label
                            htmlFor={`qty-${line.id}`}
                            className="rp-sr-only"
                          >
                            Quantity for {line.name_snapshot}
                          </label>
                          <input
                            id={`qty-${line.id}`}
                            name="quantity"
                            type="number"
                            min={1}
                            defaultValue={line.quantity}
                            className="rp-input rp-input-sm rp-mono"
                            style={{ width: 64 }}
                          />
                          <button
                            type="submit"
                            className="rp-btn rp-btn-sm"
                            disabled={qtyPending}
                          >
                            Update
                          </button>
                        </form>
                        <form action={removeAction}>
                          <input
                            type="hidden"
                            name="outletId"
                            value={props.outletId}
                          />
                          <input
                            type="hidden"
                            name="orderId"
                            value={activeOrder.id}
                          />
                          <input type="hidden" name="lineId" value={line.id} />
                          <button
                            type="submit"
                            className="rp-btn rp-btn-sm rp-btn-danger"
                            disabled={removePending}
                          >
                            Remove
                          </button>
                        </form>
                      </div>
                    ) : null}

                    {/* Sent line cancel trigger (owner/manager only) */}
                    {activeOrder.status === "open" &&
                    line.status === "active" &&
                    line.kot_sent_at &&
                    canManage ? (
                      <div style={{ marginTop: 6 }}>
                        {confirmPanel?.kind === "cancel-line" &&
                        confirmPanel.orderLineId === line.id ? (
                          <form
                            action={cancelLineAction}
                            style={{
                              display: "grid",
                              gap: 6,
                              padding: 8,
                              background: "var(--surface-low)",
                              border: "1px solid var(--error)",
                              borderRadius: "var(--radius)",
                            }}
                          >
                            <input
                              type="hidden"
                              name="outletId"
                              value={props.outletId}
                            />
                            <input
                              type="hidden"
                              name="orderLineId"
                              value={line.id}
                            />
                            <input
                              name="reason"
                              className="rp-input rp-input-sm"
                              placeholder="Reason for cancelling sent line"
                              required
                            />
                            <div style={{ display: "flex", gap: 6 }}>
                              <button
                                type="submit"
                                className="rp-btn rp-btn-sm rp-btn-danger"
                                disabled={cancelLinePending}
                              >
                                {cancelLinePending
                                  ? "Cancelling..."
                                  : "Confirm Cancel"}
                              </button>
                              <button
                                type="button"
                                className="rp-btn rp-btn-sm"
                                onClick={() => setConfirmPanel(null)}
                              >
                                Back
                              </button>
                            </div>
                          </form>
                        ) : (
                          <button
                            type="button"
                            className="rp-btn rp-btn-sm rp-btn-danger"
                            onClick={() =>
                              setConfirmPanel({
                                kind: "cancel-line",
                                orderLineId: line.id,
                                name: line.name_snapshot,
                              })
                            }
                          >
                            Cancel Sent Line
                          </button>
                        )}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>

              <hr className="rp-divider-dashed" style={{ margin: "2px 0" }} />

              {/* Totals: Open order = Subtotal (before GST) only; Billed = full server CGST/SGST */}
              {!activeBill ? (
                <div className="rp-label-row">
                  <span className="rp-muted">Subtotal (before GST)</span>
                  <strong className="rp-mono" style={{ fontSize: 16 }}>
                    {formatPaise(orderSubtotal(activeOrder.id))}
                  </strong>
                </div>
              ) : (
                <div style={{ display: "grid", gap: 4, fontSize: 13 }}>
                  <div className="rp-label-row">
                    <span className="rp-muted">
                      Bill #{activeBill.bill_number} Subtotal (GST excl.)
                    </span>
                    <span className="rp-mono">
                      {formatPaise(activeBill.subtotal_paise)}
                    </span>
                  </div>
                  {activeBill.discount_paise > 0 ? (
                    <div className="rp-label-row">
                      <span className="rp-muted">
                        Discount
                        {activeBill.discount_reason
                          ? ` (${activeBill.discount_reason})`
                          : ""}
                      </span>
                      <span className="rp-mono">
                        -{formatPaise(activeBill.discount_paise)}
                      </span>
                    </div>
                  ) : null}
                  <div className="rp-label-row">
                    <span className="rp-muted">CGST</span>
                    <span className="rp-mono">
                      {formatPaise(activeBill.cgst_paise)}
                    </span>
                  </div>
                  <div className="rp-label-row">
                    <span className="rp-muted">SGST</span>
                    <span className="rp-mono">
                      {formatPaise(activeBill.sgst_paise)}
                    </span>
                  </div>
                  <hr className="rp-divider-dashed" style={{ margin: "4px 0" }} />
                  <div className="rp-label-row" style={{ fontSize: 16 }}>
                    <strong>Total Payable</strong>
                    <strong className="rp-mono">
                      {formatPaise(activeBill.total_paise)}
                    </strong>
                  </div>
                  <div className="rp-label-row">
                    <span className="rp-muted">
                      Paid: {formatPaise(activePaidPaise)}
                    </span>
                    <strong className="rp-mono">
                      Due:{" "}
                      {formatPaise(activeBill.total_paise - activePaidPaise)}
                    </strong>
                  </div>
                </div>
              )}

              {/* Primary KOT & Bill actions */}
              {activeOrder.status === "open" ? (
                <div style={{ display: "grid", gap: 8 }}>
                  <form action={sendKotAction}>
                    <input
                      type="hidden"
                      name="outletId"
                      value={props.outletId}
                    />
                    <input
                      type="hidden"
                      name="orderId"
                      value={activeOrder.id}
                    />
                    <input type="hidden" name="idempotencyKey" value={kotKey} />
                    <button
                      type="submit"
                      className="rp-btn rp-btn-primary rp-btn-full"
                      disabled={sendKotPending || activeUnsentCount === 0}
                    >
                      {sendKotPending
                        ? "Sending..."
                        : activeUnsentCount > 0
                          ? `Send to Kitchen (${activeUnsentCount} unsent)`
                          : "All Lines Sent"}
                    </button>
                  </form>

                  <form action={billAction}>
                    <input
                      type="hidden"
                      name="outletId"
                      value={props.outletId}
                    />
                    <input
                      type="hidden"
                      name="orderId"
                      value={activeOrder.id}
                    />
                    <button
                      type="submit"
                      className="rp-btn rp-btn-md rp-btn-full"
                      disabled={anyMoneyPending || activeUnsentCount > 0}
                    >
                      {billPending ? "Generating Bill..." : "Generate Bill"}
                    </button>
                  </form>
                </div>
              ) : null}

              {/* Payment & Discount (billed) */}
              {activeBill ? (
                <div style={{ display: "grid", gap: 8 }}>
                  {canTakePayment ? (
                    <form
                      action={paymentAction}
                      style={{
                        display: "grid",
                        gap: 8,
                        paddingTop: 8,
                        borderTop: "1px dashed var(--border)",
                      }}
                    >
                      <input
                        type="hidden"
                        name="outletId"
                        value={props.outletId}
                      />
                      <input
                        type="hidden"
                        name="billId"
                        value={activeBill.id}
                      />
                      <input
                        type="hidden"
                        name="idempotencyKey"
                        value={payKey}
                      />
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "100px minmax(0, 1fr)",
                          gap: 8,
                        }}
                      >
                        <select
                          name="method"
                          defaultValue="cash"
                          aria-label="Payment method"
                          className="rp-select rp-select-sm"
                        >
                          <option value="cash">Cash</option>
                          <option value="upi">UPI</option>
                          <option value="card">Card</option>
                        </select>
                        <input
                          key={`${activeBill.id}-${activeBill.total_paise - activePaidPaise}`}
                          name="amount"
                          type="text"
                          inputMode="decimal"
                          defaultValue={formatPaiseToRupeesInput(
                            activeBill.total_paise - activePaidPaise
                          )}
                          aria-label="Payment amount (₹)"
                          placeholder="Amount (₹)"
                          className="rp-input rp-input-sm rp-mono"
                          required
                        />
                      </div>
                      <button
                        type="submit"
                        className="rp-btn rp-btn-success rp-btn-full"
                        disabled={anyMoneyPending}
                      >
                        {paymentPending ? "Recording..." : "Record Payment"}
                      </button>
                    </form>
                  ) : null}

                  {/* Discount with confirmation step */}
                  {canManage && activeBillPayments.length === 0 ? (
                    confirmPanel?.kind === "discount" &&
                    confirmPanel.billId === activeBill.id ? (
                      <form
                        action={discountAction}
                        style={{
                          display: "grid",
                          gap: 6,
                          padding: 10,
                          background: "var(--surface-low)",
                          border: "1px solid var(--border-strong)",
                          borderRadius: "var(--radius)",
                        }}
                      >
                        <input
                          type="hidden"
                          name="outletId"
                          value={props.outletId}
                        />
                        <input
                          type="hidden"
                          name="billId"
                          value={activeBill.id}
                        />
                        <input
                          name="discountAmount"
                          type="text"
                          inputMode="decimal"
                          placeholder="Discount (₹)"
                          aria-label="Discount amount (₹)"
                          className="rp-input rp-input-sm rp-mono"
                          required
                        />
                        <input
                          name="reason"
                          placeholder="Discount reason (required)"
                          className="rp-input rp-input-sm"
                          required
                        />
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="submit"
                            className="rp-btn rp-btn-primary rp-btn-sm"
                            disabled={anyMoneyPending}
                          >
                            {discountPending
                              ? "Applying..."
                              : "Confirm Discount"}
                          </button>
                          <button
                            type="button"
                            className="rp-btn rp-btn-sm"
                            onClick={() => setConfirmPanel(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        className="rp-btn rp-btn-sm"
                        disabled={anyMoneyPending}
                        onClick={() =>
                          setConfirmPanel({
                            kind: "discount",
                            billId: activeBill.id,
                            subtotalPaise: activeBill.subtotal_paise,
                          })
                        }
                      >
                        Apply Discount
                      </button>
                    )
                  ) : null}
                </div>
              ) : null}

              {/* Close Empty Order (all sent lines cancelled) for owner/manager */}
              {canManage &&
              activeOrder.status === "open" &&
              activeOrderLines.length > 0 &&
              activeOrderLines.every((l) => l.status === "cancelled") &&
              !activeBill ? (
                <form action={voidAction}>
                  <input type="hidden" name="outletId" value={props.outletId} />
                  <input type="hidden" name="orderId" value={activeOrder.id} />
                  <input
                    type="hidden"
                    name="reason"
                    value="All sent lines cancelled"
                  />
                  <button
                    type="submit"
                    className="rp-btn rp-btn-primary rp-btn-full"
                    disabled={anyMoneyPending}
                  >
                    {voidPending ? "Closing..." : "Close Empty Order"}
                  </button>
                </form>
              ) : null}

              {/* Void Order with confirmation step */}
              {canManage && activeBillPayments.length === 0 ? (
                confirmPanel?.kind === "void" &&
                confirmPanel.orderId === activeOrder.id ? (
                  <form
                    action={voidAction}
                    style={{
                      display: "grid",
                      gap: 6,
                      padding: 10,
                      background: "var(--surface-low)",
                      border: "1px solid var(--error)",
                      borderRadius: "var(--radius)",
                    }}
                  >
                    <input
                      type="hidden"
                      name="outletId"
                      value={props.outletId}
                    />
                    <input
                      type="hidden"
                      name="orderId"
                      value={activeOrder.id}
                    />
                    <input
                      name="reason"
                      placeholder="Void reason (required)"
                      className="rp-input rp-input-sm"
                      required
                    />
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="submit"
                        className="rp-btn rp-btn-danger rp-btn-sm"
                        disabled={anyMoneyPending}
                      >
                        {voidPending ? "Voiding..." : "Confirm Void"}
                      </button>
                      <button
                        type="button"
                        className="rp-btn rp-btn-sm"
                        onClick={() => setConfirmPanel(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="rp-btn rp-btn-danger rp-btn-sm"
                    disabled={anyMoneyPending}
                    onClick={() =>
                      setConfirmPanel({ kind: "void", orderId: activeOrder.id })
                    }
                  >
                    Void Order
                  </button>
                )
              ) : null}
            </div>
          )}
        </aside>
      </div>

      {/* Mobile Sticky Summary Bar (when viewing menu on phone) */}
      {mobilePane === "menu" && activeOrder ? (
        <div className="rp-mobile-sticky-bar">
          <div>
            <div style={{ fontSize: 12, fontWeight: 600 }}>
              {props.tables.find((t) => t.id === activeOrder.table_id)?.name ??
                "Takeaway"}{" "}
              · {activeUnsentCount} unsent
            </div>
            <div className="rp-mono" style={{ fontWeight: 700 }}>
              {formatPaise(orderSubtotal(activeOrder.id))}
            </div>
          </div>
          <button
            type="button"
            className="rp-btn rp-btn-primary"
            onClick={() => setMobilePane("order")}
          >
            View Order ({activeOrderLines.length})
          </button>
        </div>
      ) : null}

      <ItemOptionsDialog
        key={
          dialogTarget?.kind === "item"
            ? `item-${dialogTarget.item.id}`
            : dialogTarget?.kind === "combo"
              ? `combo-${dialogTarget.combo.id}`
              : "closed"
        }
        target={dialogTarget}
        matchingCombos={
          dialogTarget?.kind === "item"
            ? props.combos.filter(
                (c) =>
                  c.isAvailable &&
                  c.items?.some((ci) => ci.item_id === dialogTarget.item.id)
              )
            : []
        }
        pending={isAdding}
        onClose={() => setDialogTarget(null)}
        onSubmit={handleAddPayload}
      />
    </div>
  );
}
