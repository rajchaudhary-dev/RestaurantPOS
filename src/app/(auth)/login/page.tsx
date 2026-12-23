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
      <h1>Sign in</h1>
      <LoginForm />
      <p>
        New restaurant owner? <Link href="/signup">Create owner account</Link>
      </p>
    </section>
  );
}
