import { describe, expect, it } from "vitest";
import {
  canAccessRoute,
  getDefaultRouteForRole,
  type AppRole,
} from "./role-guard";

describe("getDefaultRouteForRole", () => {
  it.each<[AppRole, string]>([
    ["owner", "/admin"],
    ["manager", "/admin"],
    ["cashier", "/pos"],
    ["waiter", "/pos"],
    ["kitchen", "/kitchen"],
  ])("redirects %s to %s", (role, expected) => {
    expect(getDefaultRouteForRole(role)).toBe(expected);
  });
});

describe("canAccessRoute", () => {
  const matrix: Array<{ role: AppRole; route: "/admin" | "/pos" | "/kitchen"; allowed: boolean }> = [
    { role: "owner", route: "/admin", allowed: true },
    { role: "owner", route: "/pos", allowed: true },
    { role: "owner", route: "/kitchen", allowed: true },
    { role: "manager", route: "/admin", allowed: true },
    { role: "manager", route: "/pos", allowed: true },
    { role: "manager", route: "/kitchen", allowed: true },
    { role: "cashier", route: "/admin", allowed: false },
    { role: "cashier", route: "/pos", allowed: true },
    { role: "cashier", route: "/kitchen", allowed: false },
    { role: "waiter", route: "/admin", allowed: false },
    { role: "waiter", route: "/pos", allowed: true },
    { role: "waiter", route: "/kitchen", allowed: false },
    { role: "kitchen", route: "/admin", allowed: false },
    { role: "kitchen", route: "/pos", allowed: false },
    { role: "kitchen", route: "/kitchen", allowed: true },
  ];

  it.each(matrix)(
    "returns $allowed for $role on $route",
    ({ role, route, allowed }) => {
      expect(canAccessRoute(role, route)).toBe(allowed);
    }
  );
});
