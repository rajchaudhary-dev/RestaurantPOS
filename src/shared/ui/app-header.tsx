import Link from "next/link";
import { signOutAction } from "@/shared/auth/actions";
import {
  canAccessRoute,
  type AppRole,
  type ProtectedRoute,
} from "@/shared/auth/role-guard";

const NAV_ITEMS: ReadonlyArray<{ href: ProtectedRoute; label: string }> = [
  { href: "/pos", label: "POS" },
  { href: "/kitchen", label: "Kitchen" },
  { href: "/admin", label: "Admin" },
];

export function AppHeader({
  role,
  activeRoute,
}: {
  role: AppRole;
  activeRoute: ProtectedRoute;
}) {
  const allowedNav = NAV_ITEMS.filter((item) => canAccessRoute(role, item.href));

  return (
    <header className="rp-header">
      <div className="rp-header-left">
        <Link href={activeRoute} className="rp-brand">
          <span className="rp-brand-mark" aria-hidden="true">
            RP
          </span>
          <span>RestaurantPOS</span>
        </Link>
        <nav aria-label="Primary" className="rp-nav">
          {allowedNav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`rp-nav-link ${
                item.href === activeRoute ? "rp-nav-link-active" : ""
              }`}
              aria-current={item.href === activeRoute ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="rp-header-right">
        <span className="rp-role-label">{role}</span>
        <form action={signOutAction}>
          <button type="submit" className="rp-btn rp-btn-sm">
            Sign out
          </button>
        </form>
      </div>
    </header>
  );
}
