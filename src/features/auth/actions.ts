"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getDefaultRouteForRole, isAppRole } from "@/shared/auth/role-guard";
import { createSupabaseServerClient } from "@/shared/supabase/server";

export interface AuthFormState {
  error: string | null;
  message?: string | null;
}

const credentialsSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

const onboardingSchema = z.object({
  restaurantName: z.string().trim().min(1, "Restaurant name is required").max(100),
  outletName: z.string().trim().min(1, "Outlet name is required").max(100),
});

export async function signInAction(
  _prevState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid credentials" };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error || !data.user) {
    return { error: error?.message ?? "Invalid email or password" };
  }

  const { data: membership } = await supabase
    .from("tenant_members")
    .select("role")
    .eq("user_id", data.user.id)
    .maybeSingle();

  if (!membership || !isAppRole(membership.role)) {
    redirect("/onboarding");
  }

  redirect(getDefaultRouteForRole(membership.role));
}

export async function signUpOwnerAction(
  _prevState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid signup input" };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp(parsed.data);

  if (error) {
    return { error: error.message };
  }

  if (!data.session) {
    return {
      error: null,
      message: "Check your email to confirm your account, then sign in.",
    };
  }

  redirect("/onboarding");
}

export async function completeOnboardingAction(
  _prevState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const parsed = onboardingSchema.safeParse({
    restaurantName: formData.get("restaurantName"),
    outletName: formData.get("outletName"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const { error } = await supabase.rpc("create_restaurant_and_outlet", {
    restaurant_name: parsed.data.restaurantName,
    outlet_name: parsed.data.outletName,
  });

  if (error) {
    return { error: error.message };
  }

  redirect("/admin");
}
