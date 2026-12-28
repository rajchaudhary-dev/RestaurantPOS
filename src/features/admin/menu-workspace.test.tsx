import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MenuWorkspace, type MenuWorkspaceProps } from "./menu-workspace";

afterEach(cleanup);

vi.mock("./menu-actions", () => ({
  createCategoryAction: vi.fn(),
  createItemAction: vi.fn(),
  updateItemAction: vi.fn(),
  createVariantAction: vi.fn(),
  updateVariantAction: vi.fn(),
  createModifierGroupAction: vi.fn(),
  createModifierAction: vi.fn(),
  updateModifierAction: vi.fn(),
  linkItemModifierGroupAction: vi.fn(),
  createComboAction: vi.fn(),
  addComboItemAction: vi.fn(),
  removeComboItemAction: vi.fn(),
  upsertItemOverrideAction: vi.fn(),
  upsertVariantOverrideAction: vi.fn(),
}));

const baseProps: MenuWorkspaceProps = {
  isOwner: true,
  categories: [{ id: "cat-1", name: "Mains", sort_order: 1 }],
  items: [
    {
      id: "item-1",
      category_id: "cat-1",
      name: "Paneer Tikka",
      description: "",
      base_price_paise: 24000,
      gst_rate_bps: 500,
      is_veg: true,
      is_available: true,
    },
  ],
  variants: [{ id: "var-1", item_id: "item-1", name: "Full", price_paise: 24000, sort_order: 1 }],
  modifierGroups: [],
  modifiers: [],
  itemModifierGroups: [],
  combos: [
    {
      id: "combo-1",
      name: "Lunch Combo",
      price_paise: 28000,
      gst_rate_bps: 500,
      is_veg: true,
      is_available: true,
    },
  ],
  comboItems: [{ combo_id: "combo-1", item_id: "item-1", variant_id: "var-1", quantity: 1 }],
  outlets: [{ id: "out-1", name: "Main Outlet" }],
  itemOverrides: [],
  variantOverrides: [],
};

describe("MenuWorkspace", () => {
  it("renders all 5 tabs and opens native dialogs without inline edit inputs", () => {
    render(<MenuWorkspace {...baseProps} />);

    expect(screen.getByRole("tab", { name: /Items/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Categories/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Modifiers/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Combos/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Outlet Overrides/i })).toBeInTheDocument();

    // No inline edit inputs on the table before clicking Edit
    expect(screen.queryByLabelText("Item Name")).not.toBeInTheDocument();

    // Clicking Edit opens the native <dialog> with item, variants, and missing modifier group message
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("dialog", { name: /Edit Item: Paneer Tikka/i })).toBeInTheDocument();
    expect((screen.getByLabelText("Base Price (₹, GST-excl.)") as HTMLInputElement).value).toBe("240");
    expect(screen.getByText("Create a modifier group first.")).toBeInTheDocument();
  });

  it("enforces manager role restrictions while allowing outlet overrides", () => {
    render(<MenuWorkspace {...baseProps} isOwner={false} />);

    expect(screen.queryByRole("button", { name: "Add Item" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Outlet Overrides/i }));
    expect(screen.getByRole("button", { name: "Add Item Override" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Variant Override" })).toBeInTheDocument();
  });

  it("shows owner-only Remove button with confirmation in combo dialog and requires variant when item has variants", () => {
    const { rerender } = render(<MenuWorkspace {...baseProps} isOwner={true} />);
    fireEvent.click(screen.getByRole("tab", { name: /Combos/i }));
    fireEvent.click(screen.getByRole("button", { name: "Manage" }));

    // Variant select is required because item-1 has variants
    const variantSelect = screen.getByLabelText(/Variant/i) as HTMLSelectElement;
    expect(variantSelect.required).toBe(true);

    // Owner sees Remove -> Confirm Remove
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.getByRole("button", { name: "Confirm Remove" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();

    // Non-owner does not see Manage/Remove
    rerender(<MenuWorkspace {...baseProps} isOwner={false} />);
    expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
  });
});
