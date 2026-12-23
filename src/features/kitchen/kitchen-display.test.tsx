import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KitchenDisplay } from "./kitchen-display";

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
        stations={[{ id: "st-1", name: "Main", is_default: true }]}
        kots={[
          {
            id: "kot-1",
            order_id: "ord-1",
            station_id: "st-1",
            kot_number: 1,
            status: "new",
            created_at: new Date().toISOString(),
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
});
