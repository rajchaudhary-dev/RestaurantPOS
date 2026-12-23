export const APP_ROLES = [
  "owner",
  "manager",
  "cashier",
  "waiter",
  "kitchen",
] as const;

export type AppRole = (typeof APP_ROLES)[number];

export type ProtectedRoute = "/admin" | "/pos" | "/kitchen";

const ROLE_DEFAULT_ROUTE: Record<AppRole, ProtectedRoute> = {
  owner: "/admin",
  manager: "/admin",
  cashier: "/pos",
  waiter: "/pos",
  kitchen: "/kitchen",
};

const ROLE_ALLOWED_ROUTES: Record<AppRole, readonly ProtectedRoute[]> = {
  owner: ["/admin", "/pos", "/kitchen"],
  manager: ["/admin", "/pos", "/kitchen"],
  cashier: ["/pos"],
  waiter: ["/pos"],
  kitchen: ["/kitchen"],
};

export function isAppRole(value: unknown): value is AppRole {
  return (
    typeof value === "string" &&
    (APP_ROLES as readonly string[]).includes(value)
  );
}

export function getDefaultRouteForRole(role: AppRole): ProtectedRoute {
  return ROLE_DEFAULT_ROUTE[role];
}

export function canAccessRoute(role: AppRole, route: ProtectedRoute): boolean {
  return ROLE_ALLOWED_ROUTES[role].includes(route);
}
