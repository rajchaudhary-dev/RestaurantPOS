import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/features/auth/login-form";
import { getDefaultRouteForRole } from "@/shared/auth/role-guard";
import { getCurrentMembership } from "@/shared/auth/session";

export default async function LoginPage() {
  const membership = await getCurrentMembership();
  if (membership) {
    redirect(getDefaultRouteForRole(membership.role));
  }

  return (
    <section>
      <h1 className="rp-sr-only">Sign in</h1>
      <p className="rp-muted" style={{ margin: "0 0 12px" }}>
        Sign in to open your outlet POS, kitchen display, or admin console.
      </p>
      <hr className="rp-divider-dashed" />
      <LoginForm />
      <hr className="rp-divider-dashed" />
      <div className="rp-label-row" style={{ fontSize: 13 }}>
        <span className="rp-muted">Setting up a new restaurant?</span>
        <Link href="/signup" style={{ fontWeight: 600 }}>
          Create owner account
        </Link>
      </div>
    </section>
  );
}
