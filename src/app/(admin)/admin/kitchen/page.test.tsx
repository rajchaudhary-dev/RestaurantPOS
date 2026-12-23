import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let mockMembership = {
  userId: "u-1",
  email: "mgr@test.local",
  tenantId: "t-1",
  role: "manager" as "owner" | "manager",
  outletId: "out-1" as string | null,
};

vi.mock("@/shared/auth/session", () => ({
  requireRouteAccess: vi.fn(async () => mockMembership),
}));

vi.mock("@/features/admin/kitchen-actions", () => ({
  assignItemStationAction: vi.fn(),
  createKitchenStationAction: vi.fn(),
  renameKitchenStationAction: vi.fn(),
}));

vi.mock("@/shared/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    from: (table: string) => {
      const dataByTable: Record<string, unknown[]> = {
        outlets: [
          { id: "out-1", name: "Outlet One" },
          { id: "out-2", name: "Outlet Two" },
        ],
        kitchen_stations: [
          { id: "st-1", outlet_id: "out-1", name: "Main One", is_default: true },
          { id: "st-2", outlet_id: "out-2", name: "Main Two", is_default: true },
        ],
        menu_items: [{ id: "item-1", name: "Dosa" }],
        item_station_assignments: [],
      };
      const rows = dataByTable[table] ?? [];
      return {
        select: () => ({
          order: async () => ({ data: rows }),
          then: (resolve: (v: { data: unknown[] }) => void) =>
            resolve({ data: rows }),
        }),
      };
    },
  })),
}));

import AdminKitchenPage from "./page";

describe("AdminKitchenPage outlet scoping", () => {
  afterEach(() => cleanup());

  it("shows only assigned outlet stations and forms to a manager", async () => {
    mockMembership = {
      userId: "u-1",
      email: "mgr@test.local",
      tenantId: "t-1",
      role: "manager",
      outletId: "out-1",
    };

    const ui = await AdminKitchenPage();
    render(ui);

    expect(screen.getByRole("heading", { name: "Outlet One" })).toBeInTheDocument();
    expect(screen.getAllByDisplayValue("Main One").length).toBeGreaterThan(0);
    expect(screen.queryByRole("heading", { name: "Outlet Two" })).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("Main Two")).not.toBeInTheDocument();
  });

  it("shows all outlets to an owner", async () => {
    mockMembership = {
      userId: "u-2",
      email: "owner@test.local",
      tenantId: "t-1",
      role: "owner",
      outletId: null,
    };

    const ui = await AdminKitchenPage();
    render(ui);

    expect(screen.getByRole("heading", { name: "Outlet One" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Outlet Two" })).toBeInTheDocument();
  });
});
