import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createOrderAction } from "./actions";
import { PosWorkspace } from "./pos-workspace";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/shared/supabase/client", () => ({
  createSupabaseBrowserClient: () => {
    const channel = {
      on: () => channel,
      subscribe: () => channel,
    };
    return {
      channel: () => channel,
      removeChannel: vi.fn(),
    };
  },
}));

vi.mock("./actions", () => ({
  addOrderLineAction: vi.fn(),
  applyDiscountAction: vi.fn(),
  cancelKotLineAction: vi.fn(),
  createFloorTableAction: vi.fn(),
  createOrderAction: vi.fn(),
  generateBillAction: vi.fn(),
  markKotServedAction: vi.fn(),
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

    // Sidebar dropdowns are removed; clicking Select opens the native <dialog>
    expect(screen.queryByLabelText("Item")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Or Combo")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    const dialog = screen.getByRole("dialog", { name: /Paneer Tikka/i });
    const scoped = within(dialog);
    expect(scoped.getByLabelText("Variant")).toBeInTheDocument();
    expect(scoped.getByLabelText(/Extra Cheese/)).toBeInTheDocument();
    expect(scoped.getByLabelText("Quantity")).toBeInTheDocument();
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

  it("scopes sidebar to selected table and takeaway", () => {
    render(
      <PosWorkspace
        outletId="outlet-1"
        role="waiter"
        tables={[
          { id: "t-1", name: "T1", capacity: 4, status: "occupied" },
          { id: "t-2", name: "T2", capacity: 4, status: "available" },
        ]}
        orders={[{ id: "ord-1", table_id: "t-1", status: "open", notes: "" }]}
        orderLines={[
          {
            id: "line-1",
            order_id: "ord-1",
            name_snapshot: "Paneer Tikka",
            variant_name_snapshot: "Half",
            unit_price_paise: 15000,
            quantity: 1,
            notes: "",
            kot_sent_at: null,
            status: "unsent",
            cancel_reason: null,
          },
        ]}
        bills={[]}
        payments={[]}
        items={[]}
        combos={[]}
      />
    );

    // Selecting available table T2 shows empty state, not T1's order
    fireEvent.click(screen.getByRole("button", { name: /T2/i }));
    expect(screen.getByText(/T2 is available/i)).toBeInTheDocument();
    expect(screen.queryByText("Paneer Tikka (Half)")).not.toBeInTheDocument();

    // Selecting Takeaway shows takeaway empty state
    fireEvent.click(screen.getByRole("button", { name: /Takeaway/i }));
    expect(screen.getByText(/No active takeaway order/i)).toBeInTheDocument();
  });

  it("shows Close Empty Order button only to owner/manager when all sent lines are cancelled", () => {
    const baseProps = {
      outletId: "outlet-1",
      tables: [{ id: "t-1", name: "T1", capacity: 4, status: "occupied" }],
      orders: [{ id: "ord-1", table_id: "t-1", status: "open", notes: "" }],
      orderLines: [
        {
          id: "line-1",
          order_id: "ord-1",
          name_snapshot: "Paneer Tikka",
          variant_name_snapshot: null,
          unit_price_paise: 25000,
          quantity: 1,
          notes: "",
          kot_sent_at: "2026-12-28T10:00:00Z",
          status: "cancelled",
          cancel_reason: "Out of stock",
        },
      ],
      bills: [],
      payments: [],
      items: [],
      combos: [],
    };

    const { rerender } = render(<PosWorkspace {...baseProps} role="waiter" />);
    expect(screen.queryByRole("button", { name: "Close Empty Order" })).not.toBeInTheDocument();

    rerender(<PosWorkspace {...baseProps} role="manager" />);
    expect(screen.getByRole("button", { name: "Close Empty Order" })).toBeInTheDocument();
  });

  it("disables adding items when selected table order is billed and explains why", () => {
    render(
      <PosWorkspace
        outletId="outlet-1"
        role="cashier"
        tables={[{ id: "t-1", name: "T1", capacity: 4, status: "occupied" }]}
        orders={[{ id: "ord-1", table_id: "t-1", status: "billed", notes: "" }]}
        orderLines={[]}
        bills={[
          {
            id: "bill-1",
            order_id: "ord-1",
            bill_number: 1,
            subtotal_paise: 10000,
            discount_paise: 0,
            discount_reason: null,
            cgst_paise: 250,
            sgst_paise: 250,
            total_paise: 10500,
            status: "unpaid",
          },
        ]}
        payments={[]}
        items={[
          {
            id: "item-1",
            name: "Masala Chai",
            effectivePricePaise: 6000,
            isAvailable: true,
            is_veg: true,
            variants: [],
            modifierGroups: [],
          },
        ]}
        combos={[]}
      />
    );

    expect(screen.getByText(/Order is billed/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Add" })).toBeDisabled();
  });

  it("shows single toast, auto-dismisses success after 3s, keeps error until dismissed, and locks rapid taps", async () => {
    vi.useFakeTimers();
    try {
      let resolveFirst!: (val: { error: string | null; success: string | null }) => void;
      vi.mocked(createOrderAction).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          })
      );

      render(
        <PosWorkspace
          outletId="outlet-1"
          role="waiter"
          tables={[{ id: "t-1", name: "T1", capacity: 4, status: "available" }]}
          orders={[]}
          orderLines={[]}
          bills={[]}
          payments={[]}
          items={[
            {
              id: "item-1",
              name: "Masala Chai",
              effectivePricePaise: 6000,
              isAvailable: true,
              is_veg: true,
              variants: [],
              modifierGroups: [],
            },
            {
              id: "item-2",
              name: "Filter Coffee",
              effectivePricePaise: 8000,
              isAvailable: true,
              is_veg: true,
              variants: [],
              modifierGroups: [],
            },
          ]}
          combos={[]}
        />
      );

      const addButtons = screen.getAllByRole("button", { name: "+ Add" });
      fireEvent.click(addButtons[0]!);

      // While in-flight, all add buttons are disabled so second tap cannot create a second order
      for (const btn of screen.getAllByRole("button", { name: "+ Add" })) {
        expect(btn).toBeDisabled();
      }
      fireEvent.click(addButtons[1]!);
      expect(createOrderAction).toHaveBeenCalledTimes(1);

      // Resolve with success -> status toast appears and auto-dismisses after 3s
      await act(async () => {
        resolveFirst({ error: null, success: "Order created." });
      });
      expect(screen.getByRole("status")).toHaveTextContent("Order created.");

      act(() => {
        vi.advanceTimersByTime(3000);
      });
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      // Trigger an error -> alert toast stays after 3s until dismissed
      vi.mocked(createOrderAction).mockResolvedValueOnce({
        error: "Something went wrong",
        success: null,
      });
      await act(async () => {
        fireEvent.click(screen.getAllByRole("button", { name: "+ Add" })[0]!);
      });
      expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");

      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.getByRole("alert")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("provides a Note button on every item and combo card opening the dialog with quantity and notes", () => {
    render(
      <PosWorkspace
        outletId="outlet-1"
        role="waiter"
        tables={[{ id: "t-1", name: "T1", capacity: 4, status: "available" }]}
        orders={[]}
        orderLines={[]}
        bills={[]}
        payments={[]}
        items={[
          {
            id: "item-1",
            name: "Masala Chai",
            effectivePricePaise: 6000,
            isAvailable: true,
            is_veg: true,
            variants: [],
            modifierGroups: [],
          },
        ]}
        combos={[
          {
            id: "combo-1",
            name: "Chai Combo",
            price_paise: 12000,
            isAvailable: true,
            items: [{ item_id: "item-1" }],
          },
        ]}
      />
    );

    const noteButtons = screen.getAllByRole("button", { name: "Note" });
    expect(noteButtons).toHaveLength(2);

    fireEvent.click(noteButtons[0]!);
    const dialog = screen.getByRole("dialog", { name: "Masala Chai" });
    expect(within(dialog).getByLabelText("Quantity")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Notes")).toBeInTheDocument();
  });

  it("shows 'Also in <combo>, ₹price' on one-tap cards and in dialog, adding combo instead of item", async () => {
    vi.mocked(createOrderAction).mockClear();
    vi.mocked(createOrderAction).mockResolvedValue({
      error: null,
      success: "Order created.",
    });

    render(
      <PosWorkspace
        outletId="outlet-1"
        role="waiter"
        tables={[{ id: "t-1", name: "T1", capacity: 4, status: "available" }]}
        orders={[]}
        orderLines={[]}
        bills={[]}
        payments={[]}
        items={[
          {
            id: "item-1",
            name: "Masala Chai",
            effectivePricePaise: 6000,
            isAvailable: true,
            is_veg: true,
            variants: [],
            modifierGroups: [],
          },
          {
            id: "item-2",
            name: "Burger",
            effectivePricePaise: 22000,
            isAvailable: true,
            is_veg: false,
            variants: [{ id: "v-1", name: "Single", effectivePricePaise: 22000 }],
            modifierGroups: [],
          },
        ]}
        combos={[
          {
            id: "combo-1",
            name: "Burger Feast Combo",
            price_paise: 28000,
            isAvailable: true,
            items: [{ item_id: "item-1" }, { item_id: "item-2" }],
          },
        ]}
      />
    );

    // One-tap item card shows the combo suggestion link
    const comboSuggestion = screen.getByRole("button", {
      name: /Also in Burger Feast Combo, ₹280\.00/i,
    });
    await act(async () => {
      fireEvent.click(comboSuggestion);
    });

    expect(createOrderAction).toHaveBeenCalledTimes(1);
    const fd = vi.mocked(createOrderAction).mock.calls[0]![1];
    expect(fd.get("comboId")).toBe("combo-1");
    expect(fd.get("itemId")).toBeNull();

    // Item with variants shows combo suggestion inside its dialog
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    const dialog = screen.getByRole("dialog", { name: "Burger" });
    expect(
      within(dialog).getByRole("button", {
        name: /Also in Burger Feast Combo, ₹280\.00/i,
      })
    ).toBeInTheDocument();
  });

  it("shows READY KOT status and Mark Served button on /pos order ledger", () => {
    render(
      <PosWorkspace
        outletId="outlet-1"
        role="waiter"
        tables={[{ id: "t-1", name: "T1", capacity: 4, status: "occupied" }]}
        orders={[{ id: "ord-1", table_id: "t-1", status: "open", notes: "" }]}
        orderLines={[]}
        kots={[{ id: "kot-1", order_id: "ord-1", kot_number: 7, status: "ready" }]}
        bills={[]}
        payments={[]}
        items={[]}
        combos={[]}
      />
    );

    expect(screen.getByText(/KOT #7 READY/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark Served" })).toBeInTheDocument();
  });
});
