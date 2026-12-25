import { redirect } from "next/navigation";
import { OnboardingForm } from "@/features/auth/onboarding-form";
import { signOutAction } from "@/shared/auth/actions";
import { getDefaultRouteForRole } from "@/shared/auth/role-guard";
import { getCurrentMembership } from "@/shared/auth/session";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { ReceiptIcon } from "@/shared/ui/icons";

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
    <>
      <header className="rp-auth-header">
        <div className="rp-brand">
          <span className="rp-brand-mark" aria-hidden="true">
            <ReceiptIcon size={18} />
          </span>
          <h1 className="rp-headline-lg">RestaurantPOS</h1>
        </div>
        <p className="rp-auth-desc">
          Name your restaurant and first outlet to launch your POS workspace.
        </p>
      </header>

      <OnboardingForm />

      <footer className="rp-auth-footer">
        <span className="rp-muted">Signed in</span>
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
    </>
  );
}
