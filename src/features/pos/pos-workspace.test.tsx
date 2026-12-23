import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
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
});
