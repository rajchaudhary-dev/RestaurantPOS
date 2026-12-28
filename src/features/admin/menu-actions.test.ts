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
  removeComboItemAction,
  updateItemAction,
  updateModifierAction,
  updateVariantAction,
} from "./menu-actions";

const VALID_UUID = "00000000-0000-4000-8000-000000000010";
const COMBO_UUID = "00000000-0000-4000-8000-000000000020";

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
});
