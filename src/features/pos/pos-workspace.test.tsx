import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PosWorkspace } from "./pos-workspace";

vi.mock("./actions", () => ({
  addOrderLineAction: vi.fn(),
  applyDiscountAction: vi.fn(),
  cancelKotLineAction: vi.fn(),
  createFloorTableAction: vi.fn(),
  createOrderAction: vi.fn(),
  generateBillAction: vi.fn(),
  recordPaymentAction: vi.fn(),
  removeOrderLineAction: vi.fn(),
  sendToKitchenAction: vi.fn(),
  transferOrderTableAction: vi.fn(),
  updateOrderLineQtyAction: vi.fn(),
  voidOrderOrBillAction: vi.fn(),
}));

describe("PosWorkspace Add Line form", () => {
  afterEach(() => cleanup());

  it("renders variant, modifier, combo, and notes fields in Add Line form", () => {
    render(
      <PosWorkspace
        outletId="outlet-1"
        role="cashier"
        tables={[{ id: "t-1", name: "T1", capacity: 4, status: "occupied" }]}
        orders={[
          { id: "ord-1", table_id: "t-1", status: "open", notes: "" },
        ]}
        orderLines={[]}
        bills={[]}
        payments={[]}
        items={[
          {
            id: "item-1",
            name: "Paneer Tikka",
            effectivePricePaise: 25000,
            isAvailable: true,
            variants: [
              { id: "var-1", name: "Half", effectivePricePaise: 15000 },
              { id: "var-2", name: "Full", effectivePricePaise: 25000 },
            ],
            modifierGroups: [
              {
                id: "mg-1",
                name: "Extras",
                min_select: 0,
                max_select: 1,
                modifiers: [
                  {
                    id: "mod-1",
                    name: "Extra Cheese",
                    price_delta_paise: 3000,
                    is_available: true,
                  },
                ],
              },
            ],
          },
        ]}
        combos={[
          {
            id: "combo-1",
            name: "Lunch Combo",
            price_paise: 39900,
            isAvailable: true,
          },
        ]}
      />
    );

    const addLineBtn = screen.getByRole("button", { name: "Add Line" });
    const addLineForm = addLineBtn.closest("form");
    expect(addLineForm).not.toBeNull();

    const scoped = within(addLineForm!);
    expect(scoped.getByLabelText("Variant")).toBeInTheDocument();
    expect(scoped.getByLabelText(/Extra Cheese/)).toBeInTheDocument();
    expect(scoped.getByLabelText("Or Combo")).toBeInTheDocument();
    expect(scoped.getByLabelText("Notes")).toBeInTheDocument();
  });

  it("labels open-order amount as Subtotal (before GST) and hides manager-only actions from waiter", () => {
    render(
      <PosWorkspace
        outletId="outlet-1"
        role="waiter"
        tables={[{ id: "t-1", name: "T1", capacity: 4, status: "occupied" }]}
        orders={[{ id: "ord-1", table_id: "t-1", status: "open", notes: "" }]}
        orderLines={[
          {
            id: "ol-1",
            order_id: "ord-1",
            name_snapshot: "Dal Makhani",
            variant_name_snapshot: null,
            unit_price_paise: 26000,
            quantity: 1,
            notes: "",
            kot_sent_at: new Date().toISOString(),
            status: "active",
            cancel_reason: null,
          },
        ]}
        bills={[]}
        payments={[]}
        items={[]}
        combos={[]}
      />
    );

    expect(screen.getByText("Subtotal (before GST)")).toBeInTheDocument();
    expect(screen.queryByText(/CGST/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Void Order" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Record Payment" })).not.toBeInTheDocument();
  });

  it("requires confirmation with reason for void order when manager", () => {
    render(
      <PosWorkspace
        outletId="outlet-1"
        role="manager"
        tables={[{ id: "t-1", name: "T1", capacity: 4, status: "occupied" }]}
        orders={[{ id: "ord-1", table_id: "t-1", status: "open", notes: "" }]}
        orderLines={[]}
        bills={[]}
        payments={[]}
        items={[]}
        combos={[]}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Void Order" }));
    expect(screen.getByPlaceholderText("Void reason (required)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm Void" })).toBeInTheDocument();
  });

  it("prefills payment input in rupees for an exact balance like ₹105.10", () => {
    render(
      <PosWorkspace
        outletId="outlet-1"
        role="cashier"
        tables={[{ id: "t-1", name: "T1", capacity: 4, status: "occupied" }]}
        orders={[{ id: "ord-1", table_id: "t-1", status: "billed", notes: "" }]}
        orderLines={[
          {
            id: "line-1",
            order_id: "ord-1",
            name_snapshot: "Masala Chai",
            variant_name_snapshot: null,
            unit_price_paise: 10010,
            quantity: 1,
            notes: "",
            kot_sent_at: null,
            status: "sent",
            cancel_reason: null,
          },
        ]}
        bills={[
          {
            id: "bill-1",
            order_id: "ord-1",
            bill_number: 1,
            subtotal_paise: 10010,
            discount_paise: 0,
            discount_reason: null,
            cgst_paise: 250,
            sgst_paise: 250,
            total_paise: 10510,
            status: "unpaid",
          },
        ]}
        payments={[]}
        items={[]}
        combos={[]}
      />
    );

    const amountInput = screen.getByLabelText("Payment amount (₹)") as HTMLInputElement;
    expect(amountInput.value).toBe("105.10");
  });
});
