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
      <h1>Owner Sign Up</h1>
      <p>Create your restaurant owner account. Staff accounts are added by an owner.</p>
      <SignupForm />
      <p>
        Already have an account? <Link href="/login">Sign in</Link>
      </p>
    </section>
  );
}
