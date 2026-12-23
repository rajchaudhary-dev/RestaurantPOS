"use client";

import { useActionState } from "react";
import { completeOnboardingAction, type AuthFormState } from "./actions";

const initialState: AuthFormState = { error: null };

export function OnboardingForm() {
  const [state, formAction, pending] = useActionState(
    completeOnboardingAction,
    initialState
  );

  return (
    <form action={formAction}>
      <div>
        <label htmlFor="restaurantName">Restaurant Name</label>
        <input id="restaurantName" name="restaurantName" type="text" required />
      </div>
      <div>
        <label htmlFor="outletName">First Outlet Name</label>
        <input id="outletName" name="outletName" type="text" required />
      </div>
      {state.error ? <p role="alert">{state.error}</p> : null}
      <button type="submit" disabled={pending}>
        {pending ? "Setting up..." : "Create restaurant & outlet"}
      </button>
    </form>
  );
}
