import type { ReactNode } from "react";
import { signOutAction } from "@/shared/auth/actions";
import { requireRouteAccess } from "@/shared/auth/session";

export default async function KitchenLayout({
  children,
}: {
  children: ReactNode;
}) {
  const membership = await requireRouteAccess("/kitchen");

  return (
    <main data-layout="kitchen">
      <header>
        <span>
          Role: {membership.role} ({membership.email ?? membership.userId})
        </span>
        <form action={signOutAction}>
          <button type="submit">Sign out</button>
        </form>
      </header>
      {children}
    </main>
  );
}
