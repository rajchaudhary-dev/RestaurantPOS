"use client";

import { useActionState } from "react";
import { signUpOwnerAction, type AuthFormState } from "./actions";

const initialState: AuthFormState = { error: null, message: null };

export function SignupForm() {
  const [state, formAction, pending] = useActionState(
    signUpOwnerAction,
    initialState
  );

  return (
    <form action={formAction}>
      <div>
        <label htmlFor="email">Owner Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" />
      </div>
      <div>
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
        />
      </div>
      {state.error ? <p role="alert">{state.error}</p> : null}
      {state.message ? <p>{state.message}</p> : null}
      <button type="submit" disabled={pending}>
        {pending ? "Creating account..." : "Create owner account"}
      </button>
    </form>
  );
}
