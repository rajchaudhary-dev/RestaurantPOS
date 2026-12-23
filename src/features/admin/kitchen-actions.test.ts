import { describe, expect, it, vi } from "vitest";

const rpcMock = vi.fn();

let mockRole: "owner" | "manager" = "owner";
let mockOutletId: string | null = null;

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/shared/auth/session", () => ({
  requireRouteAccess: vi.fn(async () => ({
    userId: "00000000-0000-4000-8000-000000000001",
    email: "owner@test.local",
    tenantId: "00000000-0000-4000-8000-000000000002",
    role: mockRole,
    outletId: mockOutletId,
  })),
}));

vi.mock("@/shared/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: rpcMock,
  }),
}));

import {
  assignItemStationAction,
  createKitchenStationAction,
  renameKitchenStationAction,
} from "./kitchen-actions";

const OUTLET_1 = "00000000-0000-4000-8000-000000000011";
const OUTLET_2 = "00000000-0000-4000-8000-000000000012";
const OTHER_UUID = "00000000-0000-4000-8000-000000000099";

describe("createKitchenStationAction validation", () => {
  it("rejects non-UUID outletId without calling RPC", async () => {
    mockRole = "owner";
    mockOutletId = null;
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

  it("rejects manager writing to another outlet without calling RPC", async () => {
    mockRole = "manager";
    mockOutletId = OUTLET_1;
    rpcMock.mockClear();

    const createFd = new FormData();
    createFd.set("outletId", OUTLET_2);
    createFd.set("name", "Grill");

    const renameFd = new FormData();
    renameFd.set("outletId", OUTLET_2);
    renameFd.set("stationId", OTHER_UUID);
    renameFd.set("name", "Grill 2");

    const assignFd = new FormData();
    assignFd.set("outletId", OUTLET_2);
    assignFd.set("itemId", OTHER_UUID);
    assignFd.set("stationId", OTHER_UUID);

    const [r1, r2, r3] = await Promise.all([
      createKitchenStationAction({ error: null, success: null }, createFd),
      renameKitchenStationAction({ error: null, success: null }, renameFd),
      assignItemStationAction({ error: null, success: null }, assignFd),
    ]);

    expect(r1.error).toMatch(/assigned outlet/i);
    expect(r2.error).toMatch(/assigned outlet/i);
    expect(r3.error).toMatch(/assigned outlet/i);
    expect(rpcMock).not.toHaveBeenCalled();
  });
});
