import { z } from "zod";

export const STAFF_ROLES = [
  "manager",
  "cashier",
  "waiter",
  "kitchen",
] as const;

export const createStaffInputSchema = z.object({
  email: z.string().email("Valid email is required"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  role: z.enum(STAFF_ROLES),
  outletId: z.string().uuid("Valid outlet is required"),
});

export type CreateStaffInput = z.infer<typeof createStaffInputSchema>;

export const createOutletInputSchema = z.object({
  name: z.string().trim().min(1, "Outlet name is required").max(100),
});
