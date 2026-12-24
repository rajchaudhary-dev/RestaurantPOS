import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "./login-form";

vi.mock("./actions", () => ({
  signInAction: vi.fn(),
}));

describe("LoginForm", () => {
  afterEach(() => cleanup());

  it("toggles password visibility with accessible button", () => {
    render(<LoginForm />);
    const pwInput = screen.getByLabelText("Password");
    expect(pwInput).toHaveAttribute("type", "password");

    const toggle = screen.getByRole("button", { name: "Show password" });
    fireEvent.click(toggle);

    expect(pwInput).toHaveAttribute("type", "text");
    expect(
      screen.getByRole("button", { name: "Hide password" })
    ).toHaveAttribute("aria-pressed", "true");
  });
});
