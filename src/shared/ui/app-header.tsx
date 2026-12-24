import Link from "next/link";
import { signOutAction } from "@/shared/auth/actions";
import {
  canAccessRoute,
  type AppRole,
  type ProtectedRoute,
} from "@/shared/auth/role-guard";
import { LogoutIcon, ReceiptIcon, StorefrontIcon } from "./icons";

const NAV_ITEMS: ReadonlyArray<{ href: ProtectedRoute; label: string }> = [
  { href: "/pos", label: "POS" },
  { href: "/kitchen", label: "Kitchen" },
  { href: "/admin", label: "Admin" },
];

export function AppHeader({
  role,
  activeRoute,
  outletName,
}: {
  role: AppRole;
  activeRoute: ProtectedRoute;
  outletName?: string | null;
}) {
  const allowedNav = NAV_ITEMS.filter((item) => canAccessRoute(role, item.href));

  return (
    <header className="rp-header">
      <div className="rp-header-left">
        <Link href={activeRoute} className="rp-brand">
          <span className="rp-brand-mark" aria-hidden="true">
            <ReceiptIcon size={18} />
          </span>
          <span className="rp-headline-md">RestaurantPOS</span>
        </Link>
        <nav aria-label="Workspace navigation" className="rp-nav">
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
        {outletName ? (
          <div className="rp-outlet-pill">
            <StorefrontIcon size={16} />
            <span>{outletName}</span>
          </div>
        ) : null}
        <span className="rp-role-label">{role}</span>
        <form action={signOutAction}>
          <button type="submit" className="rp-btn rp-btn-sm">
            <LogoutIcon size={16} />
            <span>Sign out</span>
          </button>
        </form>
      </div>
    </header>
  );
}
