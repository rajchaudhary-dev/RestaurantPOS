import Link from "next/link";
import { redirect } from "next/navigation";
import { SignupForm } from "@/features/auth/signup-form";
import { getDefaultRouteForRole } from "@/shared/auth/role-guard";
import { getCurrentMembership } from "@/shared/auth/session";

export default async function SignupPage() {
  const membership = await getCurrentMembership();
  if (membership) {
    redirect(getDefaultRouteForRole(membership.role));
  }

  return (
    <section>
      <h1 className="rp-sr-only">Owner Sign Up</h1>
      <p className="rp-muted" style={{ margin: "0 0 12px" }}>
        Create an owner account to set up your restaurant and outlets. Staff
        accounts are added later in Admin.
      </p>
      <hr className="rp-divider-dashed" />
      <SignupForm />
      <hr className="rp-divider-dashed" />
      <div className="rp-label-row" style={{ fontSize: 13 }}>
        <span className="rp-muted">Already have an account?</span>
        <Link href="/login" style={{ fontWeight: 600 }}>
          Sign in
        </Link>
      </div>
    </section>
  );
}
