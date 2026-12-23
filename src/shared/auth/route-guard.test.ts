import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { evaluateRouteAccess } from "./route-guard";

describe("evaluateRouteAccess", () => {
  it.each(["/pos", "/pos/tables", "/kitchen", "/admin", "/admin/settings"])(
    "redirects signed-out user on protected route %s to /login",
    (pathname) => {
      const request = new NextRequest(`http://localhost:3000${pathname}`);
      const result = evaluateRouteAccess(request, null);

      expect(result.action).toBe("redirect");
      if (result.action === "redirect") {
        expect(result.destination.pathname).toBe("/login");
      }
    }
  );

  it.each(["/pos", "/kitchen", "/admin"])(
    "allows signed-in user on protected route %s",
    (pathname) => {
      const request = new NextRequest(`http://localhost:3000${pathname}`);
      const result = evaluateRouteAccess(request, { id: "user-123" });

      expect(result.action).toBe("allow");
    }
  );

  it.each(["/order", "/order/123", "/login"])(
    "allows signed-out user on public route %s",
    (pathname) => {
      const request = new NextRequest(`http://localhost:3000${pathname}`);
      const result = evaluateRouteAccess(request, null);

      expect(result.action).toBe("allow");
    }
  );
});
