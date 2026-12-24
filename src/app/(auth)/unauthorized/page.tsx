import Link from "next/link";
import { signOutAction } from "@/shared/auth/actions";
import { getDefaultRouteForRole } from "@/shared/auth/role-guard";
import { getCurrentMembership } from "@/shared/auth/session";

export default async function UnauthorizedPage() {
  const membership = await getCurrentMembership();

  return (
    <section>
      <hr className="rp-divider-dashed" />
      <h1 className="rp-h1" style={{ marginBottom: 8 }}>
        403 — Access Denied
      </h1>
      <p className="rp-muted" style={{ margin: "0 0 16px" }}>
        Your current role does not have permission to open this route. Return to
        your assigned workspace or sign in with another account.
      </p>
      {membership ? (
        <Link
          href={getDefaultRouteForRole(membership.role)}
          className="rp-btn rp-btn-primary rp-btn-full"
        >
          Back to {membership.role === "owner" || membership.role === "manager" ? "Admin" : membership.role === "kitchen" ? "Kitchen" : "POS"} workspace
        </Link>
      ) : (
        <Link href="/login" className="rp-btn rp-btn-primary rp-btn-full">
          Sign in
        </Link>
      )}
      {membership ? (
        <>
          <hr className="rp-divider-dashed" />
          <div className="rp-label-row" style={{ fontSize: 13 }}>
            <span className="rp-muted rp-mono">Role: {membership.role}</span>
            <form action={signOutAction}>
              <button type="submit" className="rp-btn rp-btn-sm">
                Sign out
              </button>
            </form>
          </div>
        </>
      ) : null}
    </section>
  );
}
