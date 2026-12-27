import Link from "next/link";
import { signOutAction } from "@/shared/auth/actions";
import { getDefaultRouteForRole } from "@/shared/auth/role-guard";
import { getCurrentMembership } from "@/shared/auth/session";
import { ReceiptIcon } from "@/shared/ui/icons";

export default async function UnauthorizedPage() {
  const membership = await getCurrentMembership();
  const roleLabel = membership
    ? membership.role.charAt(0).toUpperCase() + membership.role.slice(1)
    : null;

  return (
    <>
      <header className="rp-auth-header">
        <div className="rp-brand">
          <span className="rp-brand-mark" aria-hidden="true">
            <ReceiptIcon size={18} />
          </span>
          <span className="rp-headline-lg">RestaurantPOS</span>
        </div>
      </header>

      <section style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <h1 className="rp-headline-md">403 — Access Denied</h1>
          <p className="rp-auth-desc">
            Your current role does not have permission to open this route. Return
            to your assigned workspace or sign in with another account.
          </p>
        </div>

        {membership ? (
          <Link
            href={getDefaultRouteForRole(membership.role)}
            className="rp-btn rp-btn-primary rp-btn-full"
          >
            Back to{" "}
            {membership.role === "owner" || membership.role === "manager"
              ? "Admin"
              : membership.role === "kitchen"
                ? "Kitchen"
                : "POS"}{" "}
            workspace
          </Link>
        ) : (
          <Link href="/login" className="rp-btn rp-btn-primary rp-btn-full">
            Sign in
          </Link>
        )}
      </section>

      {membership ? (
        <footer className="rp-auth-footer">
          <span className="rp-muted">Signed in · Role: {roleLabel}</span>
          <form action={signOutAction}>
            <button
              type="submit"
              className="rp-auth-link"
              style={{
                background: "transparent",
                border: 0,
                padding: 0,
                cursor: "pointer",
              }}
            >
              Sign out
            </button>
          </form>
        </footer>
      ) : null}
    </>
  );
}
