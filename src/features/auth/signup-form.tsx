"use client";

import { useActionState } from "react";
import { StatusAlert } from "@/shared/ui/status-alert";
import { signUpOwnerAction, type AuthFormState } from "./actions";
import { PasswordField } from "./password-field";

const initialState: AuthFormState = { error: null, message: null };

export function SignupForm() {
  const [state, formAction, pending] = useActionState(
    signUpOwnerAction,
    initialState
  );

  return (
    <form action={formAction} className="rp-form">
      <div className="rp-field">
        <label htmlFor="email" className="rp-label">
          Owner email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          className="rp-input"
          required
          autoComplete="email"
          placeholder="owner@restaurant.in"
        />
      </div>
      <PasswordField
        id="password"
        name="password"
        label="Password"
        autoComplete="new-password"
        minLength={8}
        placeholder="Create a password"
      />
      <StatusAlert error={state.error} success={state.message} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary rp-btn-full"
        disabled={pending}
      >
        {pending ? "Creating account..." : "Create owner account"}
      </button>
    </form>
  );
}
