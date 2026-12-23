import { redirect } from "next/navigation";
import { OnboardingForm } from "@/features/auth/onboarding-form";
import { signOutAction } from "@/shared/auth/actions";
import { getDefaultRouteForRole } from "@/shared/auth/role-guard";
import { getCurrentMembership } from "@/shared/auth/session";
import { createSupabaseServerClient } from "@/shared/supabase/server";

export default async function OnboardingPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const membership = await getCurrentMembership();
  if (membership) {
    redirect(getDefaultRouteForRole(membership.role));
  }

  return (
    <section>
      <h1>Set Up Your Restaurant</h1>
      <p>Create your restaurant and first outlet to continue.</p>
      <OnboardingForm />
      <form action={signOutAction}>
        <button type="submit">Sign out</button>
      </form>
    </section>
  );
}
