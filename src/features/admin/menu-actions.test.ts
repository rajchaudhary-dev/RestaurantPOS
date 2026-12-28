import { describe, expect, it, vi } from "vitest";

const fromMock = vi.fn();
let mockRole: "owner" | "manager" | "cashier" | "waiter" = "manager";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/shared/auth/session", () => ({
  requireRouteAccess: vi.fn(async () => ({
    userId: "00000000-0000-4000-8000-000000000001",
    email: "staff@test.local",
    tenantId: "00000000-0000-4000-8000-000000000002",
    role: mockRole,
    outletId: "00000000-0000-4000-8000-000000000003",
  })),
}));

vi.mock("@/shared/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    from: fromMock,
  })),
}));

import {
  addComboItemAction,
  createCategoryAction,
  createVariantAction,
  deleteModifierAction,
  deleteModifierGroupAction,
  removeComboItemAction,
  updateItemAction,
  updateModifierAction,
  updateVariantAction,
} from "./menu-actions";

const VALID_UUID = "00000000-0000-4000-8000-000000000010";
const COMBO_UUID = "00000000-0000-4000-8000-000000000020";
const GROUP_UUID = "00000000-0000-4000-8000-000000000030";

describe("Admin menu edit actions role checks", () => {
  it.each(["manager", "cashier", "waiter"] as const)(
    "denies %s from updating items, modifiers, and variants",
    async (role) => {
      mockRole = role;
      fromMock.mockClear();

      const itemFd = new FormData();
      itemFd.set("itemId", VALID_UUID);
      itemFd.set("name", "Updated");
      itemFd.set("basePrice", "150");

      const modFd = new FormData();
      modFd.set("modifierId", VALID_UUID);
      modFd.set("name", "Updated Mod");
      modFd.set("priceDelta", "20");

      const varFd = new FormData();
      varFd.set("variantId", VALID_UUID);
      varFd.set("price", "180");

      const [r1, r2, r3] = await Promise.all([
        updateItemAction({ error: null, success: null }, itemFd),
        updateModifierAction({ error: null, success: null }, modFd),
        updateVariantAction({ error: null, success: null }, varFd),
      ]);

      expect(r1.error).toMatch(/Only owners/i);
      expect(r2.error).toMatch(/Only owners/i);
      expect(r3.error).toMatch(/Only owners/i);
      expect(fromMock).not.toHaveBeenCalled();
    }
  );

  it("denies non-owners from removing combo items", async () => {
    mockRole = "manager";
    fromMock.mockClear();

    const fd = new FormData();
    fd.set("comboId", COMBO_UUID);
    fd.set("itemId", VALID_UUID);

    const res = await removeComboItemAction({ error: null, success: null }, fd);
    expect(res.error).toMatch(/Only owners/i);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("shows friendly combo message with real names instead of raw UUID error when adding variant", async () => {
    mockRole = "owner";
    fromMock.mockReset();
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    fromMock.mockImplementation((table: string) => {
      if (table === "menu_variants") {
        return {
          insert: vi.fn(async () => ({
            error: {
              message: `Cannot add variant to item ${VALID_UUID} because it is used in a combo without a variant_id`,
            },
          })),
        };
      }
      if (table === "menu_items") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { name: "Cold Coffee" } }),
              }),
            }),
          }),
        };
      }
      if (table === "combo_items") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                is: async () => ({ data: [{ combo_id: COMBO_UUID }] }),
              }),
            }),
          }),
        };
      }
      if (table === "combos") {
        return {
          select: () => ({
            in: () => ({
              eq: async () => ({ data: [{ name: "Burger Feast Combo" }] }),
            }),
          }),
        };
      }
      return {};
    });

    const fd = new FormData();
    fd.set("itemId", VALID_UUID);
    fd.set("name", "Large");
    fd.set("price", "180");

    const res = await createVariantAction({ error: null, success: null }, fd);
    expect(res.error).toBe(
      "Cold Coffee is part of Burger Feast Combo. Remove it from the combo, add the sizes, then add it back and choose a size."
    );
    expect(res.error).not.toContain(VALID_UUID);
    expect(res.error).not.toContain("variant_id");
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it("requires a variant when adding an item with variants to a combo", async () => {
    mockRole = "owner";
    fromMock.mockReset();

    fromMock.mockImplementation((table: string) => {
      if (table === "menu_variants") {
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({ count: 2 }),
            }),
          }),
        };
      }
      return {};
    });

    const fd = new FormData();
    fd.set("comboId", COMBO_UUID);
    fd.set("itemId", VALID_UUID);
    fd.set("variantId", "");
    fd.set("quantity", "1");

    const res = await addComboItemAction({ error: null, success: null }, fd);
    expect(res.error).toMatch(/select a variant/i);
  });

  it("sanitizes raw database errors in admin menu actions and logs details", async () => {
    mockRole = "owner";
    fromMock.mockReset();
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    fromMock.mockImplementation(() => ({
      insert: async () => ({
        error: {
          code: "23505",
          message: 'duplicate key value violates unique constraint "menu_categories_tenant_id_name_key"',
        },
      }),
    }));

    const fd = new FormData();
    fd.set("name", "Mains");
    fd.set("sortOrder", "1");

    const res = await createCategoryAction({ error: null, success: null }, fd);
    expect(res.error).toBeTruthy();
    expect(res.error).not.toContain("menu_categories_tenant_id_name_key");
    expect(res.error).not.toContain("duplicate key");
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it("denies non-owners from deleting a modifier or modifier group", async () => {
    mockRole = "manager";
    fromMock.mockClear();

    const mFd = new FormData();
    mFd.set("modifierId", VALID_UUID);
    const gFd = new FormData();
    gFd.set("groupId", GROUP_UUID);

    const [r1, r2] = await Promise.all([
      deleteModifierAction({ error: null, success: null }, mFd),
      deleteModifierGroupAction({ error: null, success: null }, gFd),
    ]);

    expect(r1.error).toMatch(/Only owners/i);
    expect(r2.error).toMatch(/Only owners/i);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("blocks deleting a modifier if remaining available options would be below min_select", async () => {
    mockRole = "owner";
    fromMock.mockReset();

    fromMock.mockImplementation((table: string) => {
      if (table === "modifiers") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: VALID_UUID,
                    name: "Mild",
                    group_id: GROUP_UUID,
                    is_available: true,
                  },
                }),
              }),
            }),
            // count query for available modifiers
            eq2: undefined,
          }),
        };
      }
      return {};
    });

    // Build a chainable mock supporting both single lookup and available count
    fromMock.mockImplementation((table: string) => {
      if (table === "modifiers") {
        return {
          select: (cols: string) => {
            if (cols === "id") {
              // available count query: .eq("group_id", ...).eq("tenant_id", ...).eq("is_available", true)
              return {
                eq: () => ({
                  eq: () => ({
                    eq: async () => ({ count: 1 }),
                  }),
                }),
              };
            }
            return {
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: VALID_UUID,
                      name: "Mild",
                      group_id: GROUP_UUID,
                      is_available: true,
                    },
                  }),
                }),
              }),
            };
          },
        };
      }
      if (table === "modifier_groups") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: GROUP_UUID, name: "Spice Level", min_select: 1 },
                }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const fd = new FormData();
    fd.set("modifierId", VALID_UUID);
    const res = await deleteModifierAction({ error: null, success: null }, fd);
    expect(res.error).toMatch(/requires at least 1/i);
  });

  it("returns an error when deleting a modifier or group affects zero rows", async () => {
    mockRole = "owner";
    fromMock.mockReset();

    fromMock.mockImplementation((table: string) => {
      if (table === "modifiers") {
        return {
          select: (cols: string) => {
            if (cols === "id") {
              return {
                eq: () => ({
                  eq: () => ({
                    eq: async () => ({ count: 0 }),
                  }),
                }),
              };
            }
            return {
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: VALID_UUID,
                      name: "Mild",
                      group_id: GROUP_UUID,
                      is_available: false,
                    },
                  }),
                }),
              }),
            };
          },
          delete: () => ({
            eq: () => ({
              eq: () => ({
                select: async () => ({ data: [], error: null }),
              }),
            }),
          }),
        };
      }
      if (table === "modifier_groups") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: GROUP_UUID, name: "Spice Level", min_select: 0 },
                }),
              }),
            }),
          }),
          delete: () => ({
            eq: () => ({
              eq: () => ({
                select: async () => ({ data: [], error: null }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const mFd = new FormData();
    mFd.set("modifierId", VALID_UUID);
    const r1 = await deleteModifierAction({ error: null, success: null }, mFd);
    expect(r1.error).toMatch(/not found/i);

    const gFd = new FormData();
    gFd.set("groupId", GROUP_UUID);
    const r2 = await deleteModifierGroupAction({ error: null, success: null }, gFd);
    expect(r2.error).toMatch(/not found/i);
  });
});
