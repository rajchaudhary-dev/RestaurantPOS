import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KitchenDisplay } from "./kitchen-display";

afterEach(cleanup);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("./actions", () => ({
  advanceKotStatusAction: vi.fn(),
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

describe("KitchenDisplay", () => {
  it("renders modifier names on KOT lines without prices", () => {
    render(
      <KitchenDisplay
        outletId="outlet-1"
        role="kitchen"
        stations={[{ id: "st-1", name: "Main", is_default: true }]}
        kots={[
          {
            id: "kot-1",
            order_id: "ord-1",
            station_id: "st-1",
            kot_number: 1,
            status: "new",
            created_at: new Date().toISOString(),
            ready_at: null,
          },
        ]}
        kotLines={[
          {
            id: "kl-1",
            kot_id: "kot-1",
            name_snapshot: "Paneer Tikka",
            variant_name_snapshot: "Full",
            modifiers_snapshot: [
              { id: "m-1", name: "Extra Mint Chutney", price_delta_paise: 2000 },
              { id: "m-2", name: "Less Spicy", price_delta_paise: 0 },
            ],
            quantity: 2,
            notes: "Charred",
            status: "active",
            cancel_reason: null,
          },
        ]}
        tables={[{ id: "t-1", name: "T1" }]}
        orders={[{ id: "ord-1", table_id: "t-1" }]}
      />
    );

    expect(screen.getByText(/Paneer Tikka/)).toBeInTheDocument();
    expect(screen.getByText(/Extra Mint Chutney/)).toBeInTheDocument();
    expect(screen.getByText(/Less Spicy/)).toBeInTheDocument();
    expect(screen.queryByText(/2000|₹/)).not.toBeInTheDocument();
  });

  it("shows Mark Served on ready tickets for waiter/cashier/manager/owner, but not kitchen", () => {
    const now = Date.now();
    const readyProps = {
      outletId: "outlet-1",
      stations: [{ id: "st-1", name: "Main", is_default: true }],
      kots: [
        {
          id: "kot-ready",
          order_id: "ord-1",
          station_id: "st-1",
          kot_number: 2,
          status: "ready",
          created_at: new Date(now - 63 * 60000).toISOString(),
          ready_at: new Date(now - 10 * 60000).toISOString(),
        },
      ],
      kotLines: [],
      tables: [{ id: "t-1", name: "T1" }],
      orders: [{ id: "ord-1", table_id: "t-1" }],
    };

    const { rerender } = render(<KitchenDisplay {...readyProps} role="kitchen" />);
    expect(screen.queryByRole("button", { name: "Mark Served" })).not.toBeInTheDocument();

    for (const allowedRole of ["waiter", "cashier", "manager", "owner"] as const) {
      rerender(<KitchenDisplay {...readyProps} role={allowedRole} />);
      expect(screen.getByRole("button", { name: "Mark Served" })).toBeInTheDocument();
    }
  });

  it("formats timers >= 60m as hours and minutes and stops at ready_at", () => {
    const now = Date.now();
    render(
      <KitchenDisplay
        outletId="outlet-1"
        role="kitchen"
        stations={[{ id: "st-1", name: "Main", is_default: true }]}
        kots={[
          {
            id: "kot-1",
            order_id: "ord-1",
            station_id: "st-1",
            kot_number: 1,
            status: "preparing",
            created_at: new Date(now - 63 * 60000).toISOString(),
            ready_at: null,
          },
          {
            id: "kot-2",
            order_id: "ord-1",
            station_id: "st-1",
            kot_number: 2,
            status: "ready",
            created_at: new Date(now - 90 * 60000).toISOString(),
            ready_at: new Date(now - 27 * 60000).toISOString(), // 63m elapsed at ready_at
          },
        ]}
        kotLines={[]}
        tables={[{ id: "t-1", name: "T1" }]}
        orders={[{ id: "ord-1", table_id: "t-1" }]}
      />
    );

    expect(screen.getAllByText("1h 3m")).toHaveLength(2);
  });

  it("hides cancelled tickets when Got it is clicked and remembers on that screen", () => {
    localStorage.clear();
    const cancelledProps = {
      outletId: "outlet-1",
      role: "kitchen",
      stations: [{ id: "st-1", name: "Main", is_default: true }],
      kots: [
        {
          id: "kot-c1",
          order_id: "ord-1",
          station_id: "st-1",
          kot_number: 5,
          status: "cancelled",
          created_at: new Date().toISOString(),
          ready_at: null,
        },
      ],
      kotLines: [],
      tables: [{ id: "t-1", name: "T1" }],
      orders: [{ id: "ord-1", table_id: "t-1" }],
    };

    const { unmount } = render(<KitchenDisplay {...cancelledProps} />);
    expect(screen.getByText("KOT #5")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByText("KOT #5")).not.toBeInTheDocument();

    unmount();
    render(<KitchenDisplay {...cancelledProps} />);
    expect(screen.queryByText("KOT #5")).not.toBeInTheDocument();
  });
});
