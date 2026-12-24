import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/features/auth/login-form";
import { getDefaultRouteForRole } from "@/shared/auth/role-guard";
import { getCurrentMembership } from "@/shared/auth/session";
import { ReceiptIcon } from "@/shared/ui/icons";

export default async function LoginPage() {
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
          Sign in to open your outlet POS, kitchen display, or admin console.
        </p>
      </header>

      <LoginForm />

      <footer className="rp-auth-footer">
        <span className="rp-muted">Setting up a new restaurant?</span>
        <Link href="/signup" className="rp-auth-link">
          Create owner account
        </Link>
      </footer>
    </>
  );
}
