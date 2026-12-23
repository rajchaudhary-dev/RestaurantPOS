import { describe, expect, it, vi } from "vitest";

const rpcMock = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/shared/auth/session", () => ({
  requireRouteAccess: vi.fn(async () => ({
    userId: "00000000-0000-4000-8000-000000000001",
    email: "kitchen@test.local",
    tenantId: "00000000-0000-4000-8000-000000000002",
    role: "kitchen",
    outletId: "00000000-0000-4000-8000-000000000003",
  })),
}));

vi.mock("@/shared/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: rpcMock,
  }),
}));

import { advanceKotStatusAction } from "./actions";

describe("advanceKotStatusAction validation", () => {
  it("rejects invalid KOT status or non-UUIDs without calling RPC", async () => {
    rpcMock.mockClear();
    const fd = new FormData();
    fd.set("outletId", "bad-id");
    fd.set("kotId", "bad-id");
    fd.set("nextStatus", "cancelled");

    const res = await advanceKotStatusAction({ error: null }, fd);
    expect(res.error).toBeTruthy();
    expect(rpcMock).not.toHaveBeenCalled();
  });
});
