import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const getUserByIdMock = vi.fn();
const tenantEqSpy = vi.fn();

vi.mock("@/shared/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    auth: {
      admin: {
        getUserById: getUserByIdMock,
      },
    },
  }),
}));

vi.mock("@/shared/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    from: (table: string) => ({
      select: () => ({
        eq: (col: string, val: string) => {
          tenantEqSpy(table, col, val);
          return {
            order: async () => {
              if (table === "outlets") {
                return {
                  data: [
                    { id: "out-1", name: "Main Outlet" },
                    { id: "out-2", name: "Second Outlet" },
                  ],
                };
              }
              if (table === "tenant_members") {
                return {
                  data: [
                    { user_id: "u-owner", role: "owner", outlet_id: null },
                    { user_id: "u-cashier", role: "cashier", outlet_id: "out-1" },
                  ],
                };
              }
              return { data: [] };
            },
          };
        },
      }),
    }),
  })),
}));

import { getAdminOutletsAndStaff } from "./staff-repository";

describe("getAdminOutletsAndStaff email scoping", () => {
  it("resolves staff emails only for owner and scopes queries to owner tenantId", async () => {
    getUserByIdMock.mockReset();
    tenantEqSpy.mockReset();
    getUserByIdMock.mockImplementation(async (uid: string) => ({
      data: { user: { email: `${uid}@spice.test` } },
    }));

    const res = await getAdminOutletsAndStaff({
      userId: "u-owner",
      email: "u-owner@spice.test",
      tenantId: "tenant-A",
      role: "owner",
      outletId: null,
    });

    expect(tenantEqSpy).toHaveBeenCalledWith("outlets", "tenant_id", "tenant-A");
    expect(tenantEqSpy).toHaveBeenCalledWith(
      "tenant_members",
      "tenant_id",
      "tenant-A"
    );
    expect(getUserByIdMock).toHaveBeenCalledTimes(2);
    expect(getUserByIdMock).toHaveBeenCalledWith("u-owner");
    expect(getUserByIdMock).toHaveBeenCalledWith("u-cashier");
    expect(res.staff).toEqual([
      { email: "u-owner@spice.test", role: "owner", outletName: "All outlets" },
      { email: "u-cashier@spice.test", role: "cashier", outletName: "Main Outlet" },
    ]);
    // Never exposes raw user_id
    expect(JSON.stringify(res.staff)).not.toContain("user_id");
  });

  it.each(["manager", "cashier", "waiter", "kitchen"] as const)(
    "never fetches or returns staff emails for %s",
    async (role) => {
      getUserByIdMock.mockReset();

      const res = await getAdminOutletsAndStaff({
        userId: "u-staff",
        email: "staff@spice.test",
        tenantId: "tenant-A",
        role,
        outletId: "out-1",
      });

      expect(getUserByIdMock).not.toHaveBeenCalled();
      expect(res.staff).toEqual([]);
      expect(res.outlets).toEqual([
        { id: "out-1", name: "Main Outlet", staffCount: 0 },
      ]);
    }
  );
});
