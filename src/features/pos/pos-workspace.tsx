"use client";

import { useActionState, useId, useState } from "react";
import { formatPaise, formatPaiseToRupeesInput } from "@/shared/money/units";
import { SearchIcon, ShoppingBagIcon } from "@/shared/ui/icons";
import { StatusAlert } from "@/shared/ui/status-alert";
import { VegDot } from "@/shared/ui/veg-dot";
import {
  addOrderLineAction,
  applyDiscountAction,
  cancelKotLineAction,
  createFloorTableAction,
  createOrderAction,
  generateBillAction,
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

function OrderLineFields({
  items,
  combos,
  selectedItemId,
  onSelectItemId,
  selectedComboId,
  onSelectComboId,
}: {
  items: PosMenuItem[];
  combos: PosCombo[];
  selectedItemId: string;
  onSelectItemId: (id: string) => void;
  selectedComboId: string;
  onSelectComboId: (id: string) => void;
}) {
  const uid = useId();
  const selectedItem = items.find((i) => i.id === selectedItemId);

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor={`${uid}-item`} className="rp-label">
          Item
        </label>
        <select
          id={`${uid}-item`}
          name="itemId"
          className="rp-select rp-select-sm"
          value={selectedItemId}
          onChange={(e) => {
            onSelectItemId(e.target.value);
            onSelectComboId("");
          }}
        >
          {items.map((item) => (
            <option key={item.id} value={item.id} disabled={!item.isAvailable}>
              {item.name} ({formatPaise(item.effectivePricePaise)})
              {!item.isAvailable ? " [Unavailable]" : ""}
            </option>
          ))}
        </select>
      </div>

      {!selectedComboId && selectedItem && selectedItem.variants.length > 0 ? (
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor={`${uid}-var`} className="rp-label">
            Variant
          </label>
          <select
            id={`${uid}-var`}
            name="variantId"
            className="rp-select rp-select-sm"
            required
          >
            {selectedItem.variants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({formatPaise(v.effectivePricePaise)})
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {!selectedComboId &&
        selectedItem?.modifierGroups.map((g) => (
          <fieldset
            key={g.id}
            style={{
              border: "1px solid var(--border)",
              borderRadius: "var(--radius)",
              padding: "8px 10px",
              margin: 0,
            }}
          >
            <legend style={{ fontSize: 12, fontWeight: 600, padding: "0 4px" }}>
              {g.name} (min {g.min_select}, max {g.max_select})
            </legend>
            <div style={{ display: "grid", gap: 4 }}>
              {g.modifiers.map((m) => (
                <label
                  key={m.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 13,
                    opacity: m.is_available ? 1 : 0.5,
                  }}
                >
                  <input
                    type="checkbox"
                    name="modifierIds"
                    value={m.id}
                    disabled={!m.is_available}
                  />
                  <span>
                    {m.name} (+{formatPaise(m.price_delta_paise)})
                    {!m.is_available ? " [Unavailable]" : ""}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}

      {combos.length > 0 ? (
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor={`${uid}-combo`} className="rp-label">
            Or Combo
          </label>
          <select
            id={`${uid}-combo`}
            name="comboId"
            className="rp-select rp-select-sm"
            value={selectedComboId}
            onChange={(e) => onSelectComboId(e.target.value)}
          >
            <option value="">None (use item above)</option>
            {combos.map((c) => (
              <option key={c.id} value={c.id} disabled={!c.isAvailable}>
                {c.name} ({formatPaise(c.price_paise)})
                {!c.isAvailable ? " [Unavailable]" : ""}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "84px minmax(0, 1fr)",
          gap: 8,
        }}
      >
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor={`${uid}-qty`} className="rp-label">
            Qty
          </label>
          <input
            id={`${uid}-qty`}
            name="quantity"
            type="number"
            min={1}
            defaultValue={1}
            className="rp-input rp-input-sm rp-mono"
            required
          />
        </div>
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor={`${uid}-notes`} className="rp-label">
            Notes
          </label>
          <input
            id={`${uid}-notes`}
            name="notes"
            className="rp-input rp-input-sm"
            placeholder="e.g. Less spicy"
          />
        </div>
      </div>
    </div>
  );
}

export function PosWorkspace(props: PosWorkspaceProps) {
  const canManage = props.role === "owner" || props.role === "manager";
  const canTakePayment = canManage || props.role === "cashier";

  // Stable idempotency keys: only rotate after a confirmed success so retries keep the same key.
  const [orderKey, setOrderKey] = useState(() => crypto.randomUUID());
  const [payKey, setPayKey] = useState(() => crypto.randomUUID());
  const [kotKey, setKotKey] = useState(() => crypto.randomUUID());

  const [tableState, tableAction, tablePending] = useActionState(
    createFloorTableAction,
    initialState
  );
  const [orderState, orderAction, orderPending] = useActionState(
    async (prev: PosActionState, fd: FormData) => {
      const res = await createOrderAction(prev, fd);
      if (res.success) setOrderKey(crypto.randomUUID());
      return res;
    },
    initialState
  );
  const [lineState, lineAction, linePending] = useActionState(
    addOrderLineAction,
    initialState
  );
  const [qtyState, qtyAction, qtyPending] = useActionState(
    updateOrderLineQtyAction,
    initialState
  );
  const [removeState, removeAction, removePending] = useActionState(
    removeOrderLineAction,
    initialState
  );
  const [transferState, transferAction, transferPending] = useActionState(
    transferOrderTableAction,
    initialState
  );
  const [billState, billAction, billPending] = useActionState(
    generateBillAction,
    initialState
  );
  const [discountState, discountAction, discountPending] = useActionState(
    applyDiscountAction,
    initialState
  );
  const [paymentState, paymentAction, paymentPending] = useActionState(
    async (prev: PosActionState, fd: FormData) => {
      const res = await recordPaymentAction(prev, fd);
      if (res.success) setPayKey(crypto.randomUUID());
      return res;
    },
    initialState
  );
  const [voidState, voidAction, voidPending] = useActionState(
    voidOrderOrBillAction,
    initialState
  );
  const [sendKotState, sendKotAction, sendKotPending] = useActionState(
    async (prev: PosActionState, fd: FormData) => {
      const res = await sendToKitchenAction(prev, fd);
      if (res.success) setKotKey(crypto.randomUUID());
      return res;
    },
    initialState
  );
  const [cancelLineState, cancelLineAction, cancelLinePending] = useActionState(
    cancelKotLineAction,
    initialState
  );

  // UI navigation & filter state
  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    props.orders[0]?.id ?? ""
  );
  const [newOrderTableId, setNewOrderTableId] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [menuQuery, setMenuQuery] = useState<string>("");
  const [selectedItemId, setSelectedItemId] = useState<string>(
    props.items[0]?.id ?? ""
  );
  const [selectedComboId, setSelectedComboId] = useState<string>("");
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
  const activeOrder =
    props.orders.find((o) => o.id === selectedOrderId) ??
    props.orders[0] ??
    null;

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
                const isSelected = Boolean(
                  (tableOrder && activeOrder?.id === tableOrder.id) ||
                    (!tableOrder &&
                      !activeOrder &&
                      newOrderTableId === t.id)
                );
                const sub = tableOrder ? orderSubtotal(tableOrder.id) : 0;

                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`rp-table-tile ${
                      isSelected ? "rp-table-tile-active" : ""
                    }`}
                    onClick={() => {
                      if (tableOrder) {
                        setSelectedOrderId(tableOrder.id);
                        setConfirmPanel(null);
                      } else {
                        setSelectedOrderId("__new__");
                        setNewOrderTableId(t.id);
                      }
                    }}
                  >
                    <div className="rp-label-row" style={{ width: "100%" }}>
                      <strong>{t.name}</strong>
                      <span className="rp-mono" style={{ fontSize: 11 }}>
                        {t.capacity}p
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
                  selectedOrderId === "__new__" && newOrderTableId === ""
                    ? "rp-table-tile-active"
                    : ""
                }`}
                onClick={() => {
                  setSelectedOrderId("__new__");
                  setNewOrderTableId("");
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
                <div style={{ width: "100%" }}>
                  <StatusAlert
                    error={tableState.error}
                    success={tableState.success}
                  />
                </div>
              </form>
            ) : null}
          </section>

          {/* Menu Catalog */}
          <section className="rp-card" aria-labelledby="menu-catalog-heading">
            <h2 id="menu-catalog-heading" className="rp-sr-only">
              Menu Catalog
            </h2>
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
                {filteredItems.map((item) => (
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
                    </div>
                    <div className="rp-label-row">
                      <span className="rp-mono" style={{ fontWeight: 700 }}>
                        {formatPaise(item.effectivePricePaise)}
                      </span>
                      <button
                        type="button"
                        className="rp-btn rp-btn-sm"
                        disabled={!item.isAvailable}
                        onClick={() => {
                          setSelectedItemId(item.id);
                          setSelectedComboId("");
                          setMobilePane("order");
                        }}
                      >
                        {!item.isAvailable
                          ? "86'd"
                          : item.variants.length > 0 ||
                              item.modifierGroups.length > 0
                            ? "Select"
                            : "+ Add"}
                      </button>
                    </div>
                  </div>
                ))}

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
                    <div className="rp-label-row">
                      <span className="rp-mono" style={{ fontWeight: 700 }}>
                        {formatPaise(combo.price_paise)}
                      </span>
                      <button
                        type="button"
                        className="rp-btn rp-btn-sm"
                        disabled={!combo.isAvailable}
                        onClick={() => {
                          setSelectedComboId(combo.id);
                          setMobilePane("order");
                        }}
                      >
                        {combo.isAvailable ? "+ Add" : "86'd"}
                      </button>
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
          {/* Active orders quick switcher */}
          {props.orders.length > 0 ? (
            <div style={{ marginBottom: 12 }}>
              <div className="rp-label-row" style={{ marginBottom: 6 }}>
                <span className="rp-label">
                  Active Orders ({props.orders.length})
                </span>
                <button
                  type="button"
                  className="rp-btn rp-btn-sm"
                  onClick={() => {
                    setSelectedOrderId("__new__");
                    setConfirmPanel(null);
                  }}
                >
                  + New Order
                </button>
              </div>
              <div className="rp-tabs">
                {props.orders.map((ord) => {
                  const tName =
                    props.tables.find((t) => t.id === ord.table_id)?.name ??
                    "Takeaway";
                  return (
                    <button
                      key={ord.id}
                      type="button"
                      className={`rp-tab ${
                        activeOrder?.id === ord.id ? "rp-tab-active" : ""
                      }`}
                      onClick={() => {
                        setSelectedOrderId(ord.id);
                        setConfirmPanel(null);
                      }}
                    >
                      {tName} ({ord.status})
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <StatusAlert error={orderState.error} success={orderState.success} />
          <StatusAlert error={lineState.error} success={lineState.success} />
          <StatusAlert error={qtyState.error} success={qtyState.success} />
          <StatusAlert error={removeState.error} success={removeState.success} />
          <StatusAlert
            error={transferState.error}
            success={transferState.success}
          />
          <StatusAlert
            error={sendKotState.error}
            success={sendKotState.success}
          />
          <StatusAlert error={billState.error} success={billState.success} />
          <StatusAlert
            error={discountState.error}
            success={discountState.success}
          />
          <StatusAlert
            error={paymentState.error}
            success={paymentState.success}
          />
          <StatusAlert error={voidState.error} success={voidState.success} />
          <StatusAlert
            error={cancelLineState.error}
            success={cancelLineState.success}
          />

          {/* NEW ORDER FORM (when no active order is selected) */}
          {!activeOrder || selectedOrderId === "__new__" ? (
            <form action={orderAction} style={{ display: "grid", gap: 10 }}>
              <h2 className="rp-h2">New Order</h2>
              <input type="hidden" name="outletId" value={props.outletId} />
              <input type="hidden" name="idempotencyKey" value={orderKey} />

              <div className="rp-field" style={{ marginBottom: 0 }}>
                <label htmlFor="ord-table" className="rp-label">
                  Table
                </label>
                <select
                  id="ord-table"
                  name="tableId"
                  className="rp-select rp-select-sm"
                  value={newOrderTableId}
                  onChange={(e) => setNewOrderTableId(e.target.value)}
                >
                  <option value="">Takeaway</option>
                  {availableTables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <OrderLineFields
                items={props.items}
                combos={props.combos}
                selectedItemId={selectedItemId}
                onSelectItemId={setSelectedItemId}
                selectedComboId={selectedComboId}
                onSelectComboId={setSelectedComboId}
              />

              <button
                type="submit"
                className="rp-btn rp-btn-primary rp-btn-full"
                disabled={
                  orderPending ||
                  (props.items.length === 0 && props.combos.length === 0)
                }
              >
                {orderPending ? "Creating Order..." : "Create Order"}
              </button>
            </form>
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

              {/* Add Line form on open orders */}
              {activeOrder.status === "open" ? (
                <form
                  action={lineAction}
                  style={{
                    paddingTop: 10,
                    borderTop: "1px dashed var(--border)",
                    display: "grid",
                    gap: 8,
                  }}
                >
                  <input type="hidden" name="outletId" value={props.outletId} />
                  <input type="hidden" name="orderId" value={activeOrder.id} />
                  <OrderLineFields
                    items={props.items}
                    combos={props.combos}
                    selectedItemId={selectedItemId}
                    onSelectItemId={setSelectedItemId}
                    selectedComboId={selectedComboId}
                    onSelectComboId={setSelectedComboId}
                  />
                  <button
                    type="submit"
                    className="rp-btn rp-btn-full"
                    disabled={linePending}
                  >
                    {linePending ? "Adding..." : "Add Line"}
                  </button>
                </form>
              ) : null}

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
    </div>
  );
}
