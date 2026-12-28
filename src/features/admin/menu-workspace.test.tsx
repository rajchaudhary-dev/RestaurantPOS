import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deleteModifierAction,
  deleteModifierGroupAction,
  removeComboItemAction,
} from "./menu-actions";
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
  deleteModifierAction: vi.fn(),
  deleteModifierGroupAction: vi.fn(),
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

  it("shows owner-only Delete buttons for modifier and group with confirmation naming affected items", () => {
    const propsWithMods: MenuWorkspaceProps = {
      ...baseProps,
      modifierGroups: [
        { id: "mg-1", name: "Spice Level", min_select: 0, max_select: 1 },
      ],
      modifiers: [
        {
          id: "mod-1",
          group_id: "mg-1",
          name: "Extra Spicy",
          price_delta_paise: 1000,
          is_available: true,
        },
      ],
      itemModifierGroups: [{ item_id: "item-1", group_id: "mg-1" }],
    };

    render(<MenuWorkspace {...propsWithMods} isOwner={true} />);
    fireEvent.click(screen.getByRole("tab", { name: /Modifiers/i }));
    fireEvent.click(screen.getByRole("button", { name: "Manage" }));

    // Single modifier delete hides Delete button, keeps Save row, and shows right-aligned prompt below
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleteModifierAction).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(screen.getByText(/Delete "Extra Spicy"\? Used by: Paneer Tikka\./i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm Delete" })).toBeInTheDocument();

    // Opening Delete Group closes the previous modifier confirmation (only one open at a time)
    fireEvent.click(screen.getByRole("button", { name: "Delete Group" }));
    expect(deleteModifierGroupAction).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Confirm Delete" })).not.toBeInTheDocument();
    expect(screen.getByText(/Paneer Tikka/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm Delete Group" })).toBeInTheDocument();

    // Closing and reopening dialog resets confirmation state
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    fireEvent.click(screen.getByRole("button", { name: "Manage" }));
    expect(screen.queryByRole("button", { name: "Confirm Delete Group" })).not.toBeInTheDocument();
  });

  it("never deletes on a single click for Remove in combo dialog", () => {
    render(<MenuWorkspace {...baseProps} isOwner={true} />);
    fireEvent.click(screen.getByRole("tab", { name: /Combos/i }));
    fireEvent.click(screen.getByRole("button", { name: "Manage" }));

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(removeComboItemAction).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Confirm Remove" })).toBeInTheDocument();
  });
});
