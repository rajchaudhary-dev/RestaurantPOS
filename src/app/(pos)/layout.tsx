import type { ReactNode } from "react";
import { requireRouteAccess } from "@/shared/auth/session";
import { AppHeader } from "@/shared/ui/app-header";

export default async function PosLayout({ children }: { children: ReactNode }) {
  const membership = await requireRouteAccess("/pos");

  return (
    <div data-layout="pos" className="rp-shell">
      <AppHeader role={membership.role} activeRoute="/pos" />
      <main className="rp-main">{children}</main>
    </div>
  );
}
