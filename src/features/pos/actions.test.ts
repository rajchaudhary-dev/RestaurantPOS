import { describe, expect, it, vi } from "vitest";

const rpcMock = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/shared/auth/session", () => ({
  requireRouteAccess: vi.fn(async () => ({
    userId: "00000000-0000-4000-8000-000000000001",
    email: "cashier@test.local",
    tenantId: "00000000-0000-4000-8000-000000000002",
    role: "cashier",
    outletId: "00000000-0000-4000-8000-000000000003",
  })),
}));

vi.mock("@/shared/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: rpcMock,
  }),
}));

vi.mock("@/shared/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(),
}));

import {
  applyDiscountAction,
  recordPaymentAction,
  removeOrderLineAction,
  updateOrderLineQtyAction,
} from "./actions";

const VALID_UUID = "00000000-0000-4000-8000-000000000010";

describe("POS server actions validation and error surfacing", () => {
  it("rejects invalid UUID / NaN in applyDiscountAction without calling RPC", async () => {
    rpcMock.mockClear();
    const fd = new FormData();
    fd.set("billId", "not-a-uuid");
    fd.set("discountPaise", "abc");
    fd.set("reason", "");

    const res = await applyDiscountAction({ error: null, success: null }, fd);
    expect(res.error).toBeTruthy();
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("rejects invalid payment method in recordPaymentAction", async () => {
    rpcMock.mockClear();
    const fd = new FormData();
    fd.set("billId", VALID_UUID);
    fd.set("method", "crypto");
    fd.set("amountPaise", "100");

    const res = await recordPaymentAction({ error: null, success: null }, fd);
    expect(res.error).toBeTruthy();
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("surfaces RPC errors in updateOrderLineQtyAction", async () => {
    rpcMock.mockResolvedValueOnce({ error: { message: "Line already sent" } });
    const fd = new FormData();
    fd.set("orderId", VALID_UUID);
    fd.set("lineId", VALID_UUID);
    fd.set("quantity", "2");

    const res = await updateOrderLineQtyAction({ error: null, success: null }, fd);
    expect(res).toEqual({ error: "Line already sent", success: null });
  });

  it("surfaces RPC errors in removeOrderLineAction", async () => {
    rpcMock.mockResolvedValueOnce({ error: { message: "Cannot remove sent line" } });
    const fd = new FormData();
    fd.set("orderId", VALID_UUID);
    fd.set("lineId", VALID_UUID);

    const res = await removeOrderLineAction({ error: null, success: null }, fd);
    expect(res).toEqual({ error: "Cannot remove sent line", success: null });
  });
});
