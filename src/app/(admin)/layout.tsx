import type { ReactNode } from "react";
import { requireRouteAccess } from "@/shared/auth/session";
import { AppHeader } from "@/shared/ui/app-header";

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const membership = await requireRouteAccess("/admin");

  return (
    <div data-layout="admin" className="rp-shell">
      <AppHeader role={membership.role} activeRoute="/admin" />
      <main className="rp-main">{children}</main>
    </div>
  );
}
