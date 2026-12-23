"use client";

import { useActionState, useState } from "react";
import { formatPaise } from "@/shared/menu/schemas";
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
  name: string;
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
  items: PosMenuItem[];
  combos: PosCombo[];
}

function StatusBanner({ state }: { state: PosActionState }) {
  return (
    <>
      {state.error ? <p role="alert">{state.error}</p> : null}
      {state.success ? <p>{state.success}</p> : null}
    </>
  );
}

export function PosWorkspace(props: PosWorkspaceProps) {
  const canManage = props.role === "owner" || props.role === "manager";
  const canTakePayment = canManage || props.role === "cashier";

  const [tableState, tableAction, tablePending] = useActionState(
    createFloorTableAction,
    initialState
  );
  const [orderState, orderAction, orderPending] = useActionState(
    createOrderAction,
    initialState
  );
  const [lineState, lineAction, linePending] = useActionState(
    addOrderLineAction,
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
    recordPaymentAction,
    initialState
  );
  const [voidState, voidAction, voidPending] = useActionState(
    voidOrderOrBillAction,
    initialState
  );
  const [sendKotState, sendKotAction, sendKotPending] = useActionState(
    sendToKitchenAction,
    initialState
  );
  const [cancelLineState, cancelLineAction, cancelLinePending] = useActionState(
    cancelKotLineAction,
    initialState
  );

  const [selectedItemId, setSelectedItemId] = useState(
    props.items[0]?.id ?? ""
  );
  const [orderKey, setOrderKey] = useState(() => crypto.randomUUID());
  const [payKey, setPayKey] = useState(() => crypto.randomUUID());
  const [kotKey, setKotKey] = useState(() => crypto.randomUUID());

  const selectedItem = props.items.find((i) => i.id === selectedItemId);
  const availableTables = props.tables.filter((t) => t.status === "available");

  return (
    <div>
      <div>
        <h2>Floor Tables</h2>
        <ul>
          {props.tables.map((t) => (
            <li key={t.id}>
              <strong>{t.name}</strong> (cap {t.capacity}) — {t.status}
            </li>
          ))}
        </ul>

        {canManage ? (
          <form action={tableAction}>
            <input type="hidden" name="outletId" value={props.outletId} />
            <label htmlFor="tbl-name">New Table</label>
            <input id="tbl-name" name="name" placeholder="T1" required />
            <label htmlFor="tbl-cap">Capacity</label>
            <input
              id="tbl-cap"
              name="capacity"
              type="number"
              min={1}
              defaultValue={4}
              required
            />
            <StatusBanner state={tableState} />
            <button type="submit" disabled={tablePending}>
              Add Table
            </button>
          </form>
        ) : null}
      </div>

      <div>
        <h2>New Order</h2>
        <form
          action={orderAction}
          onSubmit={() => setOrderKey(crypto.randomUUID())}
        >
          <input type="hidden" name="outletId" value={props.outletId} />
          <input type="hidden" name="idempotencyKey" value={orderKey} />
          <label htmlFor="ord-table">Table</label>
          <select id="ord-table" name="tableId" defaultValue="">
            <option value="">Takeaway</option>
            {availableTables.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <label htmlFor="ord-item">Item</label>
          <select
            id="ord-item"
            name="itemId"
            value={selectedItemId}
            onChange={(e) => setSelectedItemId(e.target.value)}
          >
            {props.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({formatPaise(item.effectivePricePaise)})
              </option>
            ))}
          </select>

          {selectedItem && selectedItem.variants.length > 0 ? (
            <>
              <label htmlFor="ord-var">Variant</label>
              <select id="ord-var" name="variantId" required>
                {selectedItem.variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({formatPaise(v.effectivePricePaise)})
                  </option>
                ))}
              </select>
            </>
          ) : null}

          {selectedItem?.modifierGroups.map((g) => (
            <fieldset key={g.id}>
              <legend>
                {g.name} (min {g.min_select}, max {g.max_select})
              </legend>
              {g.modifiers.map((m) => (
                <label key={m.id}>
                  <input type="checkbox" name="modifierIds" value={m.id} />
                  {m.name} (+{formatPaise(m.price_delta_paise)})
                </label>
              ))}
            </fieldset>
          ))}

          {props.combos.length > 0 ? (
            <>
              <label htmlFor="ord-combo">Or Combo</label>
              <select id="ord-combo" name="comboId" defaultValue="">
                <option value="">None (use item above)</option>
                {props.combos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({formatPaise(c.price_paise)})
                  </option>
                ))}
              </select>
            </>
          ) : null}

          <label htmlFor="ord-qty">Qty</label>
          <input
            id="ord-qty"
            name="quantity"
            type="number"
            min={1}
            defaultValue={1}
            required
          />
          <label htmlFor="ord-notes">Notes</label>
          <input id="ord-notes" name="notes" />
          <StatusBanner state={orderState} />
          <button type="submit" disabled={orderPending}>
            Create Order
          </button>
        </form>
      </div>

      <div>
        <h2>Active Orders &amp; Bills ({props.orders.length})</h2>
        <StatusBanner state={lineState} />
        <StatusBanner state={transferState} />
        <StatusBanner state={billState} />
        <StatusBanner state={discountState} />
        <StatusBanner state={paymentState} />
        <StatusBanner state={voidState} />
        <StatusBanner state={sendKotState} />
        <StatusBanner state={cancelLineState} />

        {props.orders.map((order) => {
          const tableName =
            props.tables.find((t) => t.id === order.table_id)?.name ??
            "Takeaway";
          const lines = props.orderLines.filter((l) => l.order_id === order.id);
          const bill = props.bills.find((b) => b.order_id === order.id);
          const billPayments = bill
            ? props.payments.filter((p) => p.bill_id === bill.id)
            : [];
          const paidPaise = billPayments.reduce(
            (sum, p) => sum + p.amount_paise,
            0
          );

          return (
            <div key={order.id}>
              <h3>
                {tableName} — {order.status.toUpperCase()}
              </h3>
              <ul>
                {lines.map((line) => (
                  <li key={line.id}>
                    {line.name_snapshot}
                    {line.variant_name_snapshot
                      ? ` (${line.variant_name_snapshot})`
                      : ""}{" "}
                    × {line.quantity} @ {formatPaise(line.unit_price_paise)}{" "}
                    <span>
                      [
                      {line.status === "cancelled"
                        ? `CANCELLED: ${line.cancel_reason ?? ""}`
                        : line.kot_sent_at
                          ? "SENT"
                          : "UNSENT"}
                      ]
                    </span>
                    {order.status === "open" &&
                    line.status === "active" &&
                    !line.kot_sent_at ? (
                      <>
                        <form action={updateOrderLineQtyAction}>
                          <input
                            type="hidden"
                            name="outletId"
                            value={props.outletId}
                          />
                          <input
                            type="hidden"
                            name="orderId"
                            value={order.id}
                          />
                          <input type="hidden" name="lineId" value={line.id} />
                          <input
                            name="quantity"
                            type="number"
                            min={1}
                            defaultValue={line.quantity}
                          />
                          <button type="submit">Update Qty</button>
                        </form>
                        <form action={removeOrderLineAction}>
                          <input
                            type="hidden"
                            name="outletId"
                            value={props.outletId}
                          />
                          <input
                            type="hidden"
                            name="orderId"
                            value={order.id}
                          />
                          <input type="hidden" name="lineId" value={line.id} />
                          <button type="submit">Remove</button>
                        </form>
                      </>
                    ) : null}
                    {order.status === "open" &&
                    line.status === "active" &&
                    line.kot_sent_at &&
                    canManage ? (
                      <form action={cancelLineAction}>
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
                          placeholder="Cancel reason"
                          required
                        />
                        <button type="submit" disabled={cancelLinePending}>
                          Cancel Sent Line
                        </button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>

              {order.status === "open" ? (
                <div>
                  <form action={lineAction}>
                    <input
                      type="hidden"
                      name="outletId"
                      value={props.outletId}
                    />
                    <input type="hidden" name="orderId" value={order.id} />
                    <select name="itemId" defaultValue={props.items[0]?.id ?? ""}>
                      {props.items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                    <input
                      name="quantity"
                      type="number"
                      min={1}
                      defaultValue={1}
                      required
                    />
                    <button type="submit" disabled={linePending}>
                      Add Line
                    </button>
                  </form>

                  {availableTables.length > 0 ? (
                    <form action={transferAction}>
                      <input
                        type="hidden"
                        name="outletId"
                        value={props.outletId}
                      />
                      <input type="hidden" name="orderId" value={order.id} />
                      <select name="targetTableId" required>
                        {availableTables.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      <button type="submit" disabled={transferPending}>
                        Transfer Table
                      </button>
                    </form>
                  ) : null}

                  <form
                    action={sendKotAction}
                    onSubmit={() => setKotKey(crypto.randomUUID())}
                  >
                    <input
                      type="hidden"
                      name="outletId"
                      value={props.outletId}
                    />
                    <input type="hidden" name="orderId" value={order.id} />
                    <input type="hidden" name="idempotencyKey" value={kotKey} />
                    <button type="submit" disabled={sendKotPending}>
                      Send to Kitchen
                    </button>
                  </form>

                  <form action={billAction}>
                    <input
                      type="hidden"
                      name="outletId"
                      value={props.outletId}
                    />
                    <input type="hidden" name="orderId" value={order.id} />
                    <button type="submit" disabled={billPending}>
                      Generate Bill
                    </button>
                  </form>
                </div>
              ) : null}

              {bill ? (
                <div>
                  <p>
                    Bill #{bill.bill_number} — Subtotal:{" "}
                    {formatPaise(bill.subtotal_paise)}, Discount:{" "}
                    {formatPaise(bill.discount_paise)}, CGST:{" "}
                    {formatPaise(bill.cgst_paise)}, SGST:{" "}
                    {formatPaise(bill.sgst_paise)}, Total:{" "}
                    <strong>{formatPaise(bill.total_paise)}</strong> (Paid:{" "}
                    {formatPaise(paidPaise)}, Due:{" "}
                    {formatPaise(bill.total_paise - paidPaise)})
                  </p>

                  {canTakePayment ? (
                    <form
                      action={paymentAction}
                      onSubmit={() => setPayKey(crypto.randomUUID())}
                    >
                      <input
                        type="hidden"
                        name="outletId"
                        value={props.outletId}
                      />
                      <input type="hidden" name="billId" value={bill.id} />
                      <input type="hidden" name="idempotencyKey" value={payKey} />
                      <select name="method" defaultValue="cash">
                        <option value="cash">Cash</option>
                        <option value="upi">UPI</option>
                        <option value="card">Card</option>
                      </select>
                      <input
                        name="amountPaise"
                        type="number"
                        min={1}
                        max={bill.total_paise - paidPaise}
                        defaultValue={bill.total_paise - paidPaise}
                        required
                      />
                      <button type="submit" disabled={paymentPending}>
                        Record Payment
                      </button>
                    </form>
                  ) : null}

                  {canManage && billPayments.length === 0 ? (
                    <form action={discountAction}>
                      <input
                        type="hidden"
                        name="outletId"
                        value={props.outletId}
                      />
                      <input type="hidden" name="billId" value={bill.id} />
                      <input
                        name="discountPaise"
                        type="number"
                        min={0}
                        max={bill.subtotal_paise}
                        placeholder="Discount (paise)"
                        required
                      />
                      <input name="reason" placeholder="Discount reason" required />
                      <button type="submit" disabled={discountPending}>
                        Apply Discount
                      </button>
                    </form>
                  ) : null}
                </div>
              ) : null}

              {canManage && billPayments.length === 0 ? (
                <form action={voidAction}>
                  <input type="hidden" name="outletId" value={props.outletId} />
                  <input type="hidden" name="orderId" value={order.id} />
                  <input name="reason" placeholder="Void reason" required />
                  <button type="submit" disabled={voidPending}>
                    Void Order
                  </button>
                </form>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
