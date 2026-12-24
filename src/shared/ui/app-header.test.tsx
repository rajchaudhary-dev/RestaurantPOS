import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppHeader } from "./app-header";

vi.mock("@/shared/auth/actions", () => ({
  signOutAction: vi.fn(),
}));

describe("AppHeader role-gated navigation", () => {
  afterEach(() => cleanup());

  it("shows only POS for waiter and cashier", () => {
    render(<AppHeader role="waiter" activeRoute="/pos" />);
    expect(screen.getByRole("link", { name: "POS" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Kitchen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
  });

  it("shows only Kitchen for kitchen role", () => {
    render(<AppHeader role="kitchen" activeRoute="/kitchen" />);
    expect(screen.getByRole("link", { name: "Kitchen" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "POS" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
  });

  it("shows POS, Kitchen, and Admin for owner and manager", () => {
    render(<AppHeader role="manager" activeRoute="/admin" />);
    expect(screen.getByRole("link", { name: "POS" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Kitchen" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Admin" })).toBeInTheDocument();
  });
});
