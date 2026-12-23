import type { NextRequest } from "next/server";

const PROTECTED_PREFIXES = ["/pos", "/kitchen", "/admin", "/onboarding"] as const;

export interface AuthenticatedUser {
  id: string;
}

export type RouteAccessDecision =
  | { action: "allow" }
  | { action: "redirect"; destination: URL };

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/**
 * Evaluates whether an incoming request is allowed or must redirect to /login.
 */
export function evaluateRouteAccess(
  request: NextRequest,
  user: AuthenticatedUser | null
): RouteAccessDecision {
  const { pathname } = request.nextUrl;

  if (!isProtectedPath(pathname) || user !== null) {
    return { action: "allow" };
  }

  const destination = request.nextUrl.clone();
  destination.pathname = "/login";
  destination.searchParams.set("next", pathname);
  return { action: "redirect", destination };
}
