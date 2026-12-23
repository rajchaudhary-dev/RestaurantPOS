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
  updateItemAction,
  updateModifierAction,
  updateVariantAction,
} from "./menu-actions";

const VALID_UUID = "00000000-0000-4000-8000-000000000010";

describe("Admin menu edit actions role checks", () => {
  it.each(["manager", "cashier", "waiter"] as const)(
    "denies %s from updating items, modifiers, and variants",
    async (role) => {
      mockRole = role;
      fromMock.mockClear();

      const itemFd = new FormData();
      itemFd.set("itemId", VALID_UUID);
      itemFd.set("name", "Updated");
      itemFd.set("basePricePaise", "15000");

      const modFd = new FormData();
      modFd.set("modifierId", VALID_UUID);
      modFd.set("name", "Updated Mod");
      modFd.set("priceDeltaPaise", "2000");

      const varFd = new FormData();
      varFd.set("variantId", VALID_UUID);
      varFd.set("pricePaise", "18000");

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
});
