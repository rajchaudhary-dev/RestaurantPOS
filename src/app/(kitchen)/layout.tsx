import type { ReactNode } from "react";
import { requireRouteAccess } from "@/shared/auth/session";
import { AppHeader } from "@/shared/ui/app-header";

export default async function KitchenLayout({
  children,
}: {
  children: ReactNode;
}) {
  const membership = await requireRouteAccess("/kitchen");

  return (
    <div data-layout="kitchen" className="rp-shell">
      <AppHeader role={membership.role} activeRoute="/kitchen" />
      <main className="rp-main">{children}</main>
    </div>
  );
}
