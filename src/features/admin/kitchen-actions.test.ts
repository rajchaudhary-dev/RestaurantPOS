import { describe, expect, it, vi } from "vitest";

const rpcMock = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/shared/auth/session", () => ({
  requireRouteAccess: vi.fn(async () => ({
    userId: "00000000-0000-4000-8000-000000000001",
    email: "owner@test.local",
    tenantId: "00000000-0000-4000-8000-000000000002",
    role: "owner",
    outletId: null,
  })),
}));

vi.mock("@/shared/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: rpcMock,
  }),
}));

import { createKitchenStationAction } from "./kitchen-actions";

describe("createKitchenStationAction validation", () => {
  it("rejects non-UUID outletId without calling RPC", async () => {
    rpcMock.mockClear();
    const fd = new FormData();
    fd.set("outletId", "not-a-uuid");
    fd.set("name", "Grill");

    const res = await createKitchenStationAction(
      { error: null, success: null },
      fd
    );
    expect(res.error).toBeTruthy();
    expect(rpcMock).not.toHaveBeenCalled();
  });
});
