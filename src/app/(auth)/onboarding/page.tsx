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
      <h1 className="rp-sr-only">Set Up Your Restaurant</h1>
      <p className="rp-muted" style={{ margin: "0 0 12px" }}>
        Name your restaurant and first outlet to launch your POS workspace.
      </p>
      <hr className="rp-divider-dashed" />
      <OnboardingForm />
      <hr className="rp-divider-dashed" />
      <div className="rp-label-row" style={{ fontSize: 13 }}>
        <span className="rp-muted">Signed in</span>
        <form action={signOutAction}>
          <button
            type="submit"
            className="rp-btn rp-btn-sm"
          >
            Sign out
          </button>
        </form>
      </div>
    </section>
  );
}
