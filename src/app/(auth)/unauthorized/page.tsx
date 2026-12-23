import Link from "next/link";
import { signOutAction } from "@/shared/auth/actions";
import { getDefaultRouteForRole } from "@/shared/auth/role-guard";
import { getCurrentMembership } from "@/shared/auth/session";

export default async function UnauthorizedPage() {
  const membership = await getCurrentMembership();

  return (
    <section>
      <h1>403 — Access Denied</h1>
      <p>You do not have permission to access this area.</p>
      {membership ? (
        <p>
          <Link href={getDefaultRouteForRole(membership.role)}>
            Go to your workspace
          </Link>
        </p>
      ) : (
        <p>
          <Link href="/login">Sign in</Link>
        </p>
      )}
      {membership ? (
        <form action={signOutAction}>
          <button type="submit">Sign out</button>
        </form>
      ) : null}
    </section>
  );
}
