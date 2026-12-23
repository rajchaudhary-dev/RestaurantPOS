import { describe, expect, it } from "vitest";
import { createStaffInputSchema } from "./staff-schema";

describe("createStaffInputSchema", () => {
  it("accepts valid staff roles with an outletId", () => {
    const parsed = createStaffInputSchema.safeParse({
      email: "cashier@example.com",
      password: "TempPassword123!",
      role: "cashier",
      outletId: "11111111-1111-4111-8111-111111111111",
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects assigning the owner role", () => {
    const parsed = createStaffInputSchema.safeParse({
      email: "owner2@example.com",
      password: "TempPassword123!",
      role: "owner",
      outletId: "11111111-1111-4111-8111-111111111111",
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects missing outletId", () => {
    const parsed = createStaffInputSchema.safeParse({
      email: "waiter@example.com",
      password: "TempPassword123!",
      role: "waiter",
    });
    expect(parsed.success).toBe(false);
  });
});
