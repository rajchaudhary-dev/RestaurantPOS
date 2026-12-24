"use client";

import { useActionState } from "react";
import { StatusAlert } from "@/shared/ui/status-alert";
import { signInAction, type AuthFormState } from "./actions";
import { PasswordField } from "./password-field";

const initialState: AuthFormState = { error: null };

export function LoginForm() {
  const [state, formAction, pending] = useActionState(signInAction, initialState);

  return (
    <form action={formAction}>
      <div className="rp-field">
        <label htmlFor="email" className="rp-label">
          Work email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          className="rp-input"
          required
          autoComplete="email"
          placeholder="you@restaurant.in"
        />
      </div>
      <PasswordField
        id="password"
        name="password"
        label="Password"
        autoComplete="current-password"
        placeholder="Enter your password"
      />
      <StatusAlert error={state.error} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary rp-btn-full"
        disabled={pending}
      >
        {pending ? "Signing in..." : "Sign in to workspace"}
      </button>
    </form>
  );
}
