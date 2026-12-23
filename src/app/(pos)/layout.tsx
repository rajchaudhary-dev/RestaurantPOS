import type { ReactNode } from "react";
import { signOutAction } from "@/shared/auth/actions";
import { requireRouteAccess } from "@/shared/auth/session";

export default async function PosLayout({ children }: { children: ReactNode }) {
  const membership = await requireRouteAccess("/pos");

  return (
    <main data-layout="pos">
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
