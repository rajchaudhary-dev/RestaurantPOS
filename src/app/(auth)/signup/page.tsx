import Link from "next/link";
import { redirect } from "next/navigation";
import { SignupForm } from "@/features/auth/signup-form";
import { getDefaultRouteForRole } from "@/shared/auth/role-guard";
import { getCurrentMembership } from "@/shared/auth/session";
import { ReceiptIcon } from "@/shared/ui/icons";

export default async function SignupPage() {
  const membership = await getCurrentMembership();
  if (membership) {
    redirect(getDefaultRouteForRole(membership.role));
  }

  return (
    <>
      <header className="rp-auth-header">
        <div className="rp-brand">
          <span className="rp-brand-mark" aria-hidden="true">
            <ReceiptIcon size={18} />
          </span>
          <h1 className="rp-headline-lg">RestaurantPOS</h1>
        </div>
        <p className="rp-auth-desc">
          Create an owner account to set up your restaurant and outlets. Staff
          accounts are added later in Admin.
        </p>
      </header>

      <SignupForm />

      <footer className="rp-auth-footer">
        <span className="rp-muted">Already have an account?</span>
        <Link href="/login" className="rp-auth-link">
          Sign in
        </Link>
      </footer>
    </>
  );
}
