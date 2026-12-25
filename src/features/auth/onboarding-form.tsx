"use client";

import { useActionState } from "react";
import { StatusAlert } from "@/shared/ui/status-alert";
import { completeOnboardingAction, type AuthFormState } from "./actions";

const initialState: AuthFormState = { error: null };

export function OnboardingForm() {
  const [state, formAction, pending] = useActionState(
    completeOnboardingAction,
    initialState
  );

  return (
    <form action={formAction} className="rp-form">
      <div className="rp-field">
        <label htmlFor="restaurantName" className="rp-label">
          Restaurant name
        </label>
        <input
          id="restaurantName"
          name="restaurantName"
          type="text"
          maxLength={100}
          className="rp-input"
          required
          placeholder="e.g. Spice Ledger Hospitality"
        />
      </div>
      <div className="rp-field">
        <label htmlFor="outletName" className="rp-label">
          First outlet name
        </label>
        <input
          id="outletName"
          name="outletName"
          type="text"
          maxLength={100}
          className="rp-input"
          required
          placeholder="e.g. Indiranagar Flagship"
        />
      </div>
      <StatusAlert error={state.error} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary rp-btn-full"
        disabled={pending}
      >
        {pending ? "Setting up..." : "Create restaurant & outlet"}
      </button>
    </form>
  );
}
