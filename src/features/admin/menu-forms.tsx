"use client";

import { useActionState, useEffect, useState } from "react";
import { formatPaiseToRupeesInput } from "@/shared/money/units";
import { StatusAlert } from "@/shared/ui/status-alert";
import {
  addComboItemAction,
  createCategoryAction,
  createComboAction,
  createItemAction,
  createModifierAction,
  createModifierGroupAction,
  createVariantAction,
  linkItemModifierGroupAction,
  updateItemAction,
  updateModifierAction,
  updateVariantAction,
  upsertItemOverrideAction,
  upsertVariantOverrideAction,
  type MenuActionState,
} from "./menu-actions";

const initial: MenuActionState = { error: null, success: null };

export function CreateCategoryForm() {
  const [state, action, pending] = useActionState(createCategoryAction, initial);
  return (
    <form action={action} style={{ display: "grid", gap: 12 }}>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor="cat-name" className="rp-label">
          Name
        </label>
        <input id="cat-name" name="name" className="rp-input" required />
      </div>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor="cat-sort" className="rp-label">
          Sort Order
        </label>
        <input
          id="cat-sort"
          name="sortOrder"
          type="number"
          defaultValue={0}
          min={0}
          className="rp-input rp-mono"
        />
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button type="submit" className="rp-btn rp-btn-primary" disabled={pending}>
        {pending ? "Creating..." : "Create Category"}
      </button>
    </form>
  );
}

export function CreateItemForm({
  categories,
}: {
  categories: Array<{ id: string; name: string }>;
}) {
  const [state, action, pending] = useActionState(createItemAction, initial);
  if (categories.length === 0) {
    return (
      <p className="rp-muted" style={{ margin: 0 }}>
        Create a category first.
      </p>
    );
  }
  return (
    <form action={action} style={{ display: "grid", gap: 12 }}>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor="item-cat" className="rp-label">
          Category
        </label>
        <select id="item-cat" name="categoryId" className="rp-select" required>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor="item-name" className="rp-label">
          Name
        </label>
        <input id="item-name" name="name" className="rp-input" required />
      </div>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor="item-desc" className="rp-label">
          Description
        </label>
        <input id="item-desc" name="description" className="rp-input" />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor="item-price" className="rp-label">
            Base Price (₹, GST-excl.)
          </label>
          <input
            id="item-price"
            name="basePrice"
            type="text"
            inputMode="decimal"
            placeholder="e.g. 220 or 220.50"
            className="rp-input rp-mono"
            required
          />
        </div>
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor="item-gst" className="rp-label">
            GST (%)
          </label>
          <input
            id="item-gst"
            name="gstPercent"
            type="text"
            inputMode="decimal"
            defaultValue="5"
            placeholder="e.g. 5 or 18"
            className="rp-input rp-mono"
            required
          />
        </div>
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
        <input name="isVeg" type="checkbox" defaultChecked /> Veg
      </label>
      <StatusAlert error={state.error} success={state.success} />
      <button type="submit" className="rp-btn rp-btn-primary" disabled={pending}>
        {pending ? "Creating..." : "Create Item"}
      </button>
    </form>
  );
}

export function EditItemForm({
  item,
}: {
  item: { id: string; name: string; base_price_paise: number; is_available: boolean };
}) {
  const [state, action, pending] = useActionState(updateItemAction, initial);
  return (
    <form action={action} style={{ display: "grid", gap: 12 }}>
      <input type="hidden" name="itemId" value={item.id} />
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor={`edit-item-name-${item.id}`} className="rp-label">
          Item Name
        </label>
        <input
          id={`edit-item-name-${item.id}`}
          name="name"
          defaultValue={item.name}
          className="rp-input"
          required
        />
      </div>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor={`edit-item-price-${item.id}`} className="rp-label">
          Base Price (₹, GST-excl.)
        </label>
        <input
          id={`edit-item-price-${item.id}`}
          name="basePrice"
          type="text"
          inputMode="decimal"
          defaultValue={formatPaiseToRupeesInput(item.base_price_paise)}
          className="rp-input rp-mono"
          required
        />
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
        <input name="isAvailable" type="checkbox" defaultChecked={item.is_available} /> Available
      </label>
      <StatusAlert error={state.error} success={state.success} />
      <button type="submit" className="rp-btn rp-btn-primary" disabled={pending}>
        {pending ? "Saving..." : "Save Item"}
      </button>
    </form>
  );
}

export function CreateVariantForm({ itemId }: { itemId: string }) {
  const [state, action, pending] = useActionState(createVariantAction, initial);
  return (
    <form action={action} style={{ display: "grid", gap: 10 }}>
      <input type="hidden" name="itemId" value={itemId} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 140px", gap: 8 }}>
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor={`var-name-${itemId}`} className="rp-label">
            Variant Name
          </label>
          <input
            id={`var-name-${itemId}`}
            name="name"
            placeholder="e.g. Large"
            className="rp-input rp-input-sm"
            required
          />
        </div>
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor={`var-price-${itemId}`} className="rp-label">
            Price (₹)
          </label>
          <input
            id={`var-price-${itemId}`}
            name="price"
            type="text"
            inputMode="decimal"
            placeholder="e.g. 220"
            className="rp-input rp-input-sm rp-mono"
            required
          />
        </div>
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button type="submit" className="rp-btn rp-btn-sm" disabled={pending}>
        {pending ? "Adding..." : "Add Variant"}
      </button>
    </form>
  );
}

export function EditVariantForm({
  variant,
}: {
  variant: { id: string; name: string; price_paise: number };
}) {
  const [state, action, pending] = useActionState(updateVariantAction, initial);
  return (
    <form
      action={action}
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) 120px auto",
        gap: 8,
        alignItems: "center",
      }}
    >
      <input type="hidden" name="variantId" value={variant.id} />
      <span style={{ fontSize: 14, fontWeight: 600 }}>{variant.name}</span>
      <input
        name="price"
        type="text"
        inputMode="decimal"
        defaultValue={formatPaiseToRupeesInput(variant.price_paise)}
        aria-label={`${variant.name} price (₹)`}
        className="rp-input rp-input-sm rp-mono"
        required
      />
      <button type="submit" className="rp-btn rp-btn-sm" disabled={pending}>
        {pending ? "Saving..." : "Save"}
      </button>
      {state.error || state.success ? (
        <div style={{ gridColumn: "1 / -1" }}>
          <StatusAlert error={state.error} success={state.success} />
        </div>
      ) : null}
    </form>
  );
}

export function LinkItemModifierGroupForm({
  itemId,
  groups,
}: {
  itemId: string;
  groups: Array<{ id: string; name: string }>;
}) {
  const [state, action, pending] = useActionState(linkItemModifierGroupAction, initial);
  if (groups.length === 0) {
    return (
      <p className="rp-muted" style={{ margin: 0 }}>
        Create a modifier group first.
      </p>
    );
  }
  return (
    <form action={action} style={{ display: "grid", gap: 10 }}>
      <input type="hidden" name="itemId" value={itemId} />
      <div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap" }}>
        <div className="rp-field" style={{ flex: 1, minWidth: 180, marginBottom: 0 }}>
          <label htmlFor={`link-group-${itemId}`} className="rp-label">
            Modifier Group
          </label>
          <select
            id={`link-group-${itemId}`}
            name="groupId"
            className="rp-select rp-select-sm"
            required
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="rp-btn rp-btn-sm" disabled={pending}>
          {pending ? "Linking..." : "Link Group"}
        </button>
      </div>
      <StatusAlert error={state.error} success={state.success} />
    </form>
  );
}

export function CreateModifierGroupForm() {
  const [state, action, pending] = useActionState(createModifierGroupAction, initial);
  return (
    <form action={action} style={{ display: "grid", gap: 12 }}>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor="mg-name" className="rp-label">
          Name
        </label>
        <input id="mg-name" name="name" className="rp-input" required />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor="mg-min" className="rp-label">
            Min Select
          </label>
          <input
            id="mg-min"
            name="minSelect"
            type="number"
            min={0}
            defaultValue={0}
            className="rp-input rp-mono"
            required
          />
        </div>
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor="mg-max" className="rp-label">
            Max Select
          </label>
          <input
            id="mg-max"
            name="maxSelect"
            type="number"
            min={1}
            defaultValue={1}
            className="rp-input rp-mono"
            required
          />
        </div>
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button type="submit" className="rp-btn rp-btn-primary" disabled={pending}>
        {pending ? "Creating..." : "Create Modifier Group"}
      </button>
    </form>
  );
}

export function CreateModifierForm({ groupId }: { groupId: string }) {
  const [state, action, pending] = useActionState(createModifierAction, initial);
  const [dismissedSuccess, setDismissedSuccess] = useState<string | null>(null);
  const shownSuccess =
    state.success && state.success !== dismissedSuccess ? state.success : null;

  useEffect(() => {
    if (!state.success) return;
    const msg = state.success;
    const timer = setTimeout(() => setDismissedSuccess(msg), 3000);
    return () => clearTimeout(timer);
  }, [state.success]);

  return (
    <form action={action} style={{ display: "grid", gap: 10 }}>
      <input type="hidden" name="groupId" value={groupId} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 140px", gap: 8 }}>
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor={`mod-name-${groupId}`} className="rp-label">
            Option Name
          </label>
          <input
            id={`mod-name-${groupId}`}
            name="name"
            placeholder="e.g. Extra Cheese"
            className="rp-input rp-input-sm"
            required
          />
        </div>
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor={`mod-delta-${groupId}`} className="rp-label">
            Price Delta (₹)
          </label>
          <input
            id={`mod-delta-${groupId}`}
            name="priceDelta"
            type="text"
            inputMode="decimal"
            defaultValue="0"
            placeholder="e.g. 0 or 20.50"
            className="rp-input rp-input-sm rp-mono"
            required
          />
        </div>
      </div>
      <StatusAlert error={state.error} success={shownSuccess} />
      <button type="submit" className="rp-btn rp-btn-sm" disabled={pending}>
        {pending ? "Adding..." : "Add Modifier"}
      </button>
    </form>
  );
}

export function EditModifierForm({
  modifier,
}: {
  modifier: { id: string; name: string; price_delta_paise: number; is_available: boolean };
}) {
  const [state, action, pending] = useActionState(updateModifierAction, initial);
  return (
    <form action={action} style={{ display: "contents" }}>
      <input type="hidden" name="modifierId" value={modifier.id} />
      <input
        name="name"
        defaultValue={modifier.name}
        aria-label="Modifier name"
        className="rp-input rp-input-sm rp-modifier-name"
        required
      />
      <input
        name="priceDelta"
        type="text"
        inputMode="decimal"
        defaultValue={formatPaiseToRupeesInput(modifier.price_delta_paise)}
        aria-label="Modifier price delta (₹)"
        className="rp-input rp-input-sm rp-mono"
        required
      />
      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, whiteSpace: "nowrap" }}>
        <input name="isAvailable" type="checkbox" defaultChecked={modifier.is_available} /> Available
      </label>
      <button type="submit" className="rp-btn rp-btn-sm" disabled={pending}>
        {pending ? "Saving..." : "Save"}
      </button>
      {state.error || state.success ? (
        <div style={{ gridColumn: "1 / -1" }}>
          <StatusAlert error={state.error} success={state.success} />
        </div>
      ) : null}
    </form>
  );
}

export function ConfirmActionButton({
  isConfirming,
  onConfirmOpen,
  onConfirmClose,
  serverAction,
  hiddenFields,
  idleLabel,
  confirmLabel,
  pendingLabel,
  confirmPrompt,
  idleClassName = "rp-btn rp-btn-sm",
  confirmClassName = "rp-btn rp-btn-primary rp-btn-sm",
  confirmFormClassName,
  mode = "both",
  onSuccess,
}: {
  isConfirming: boolean;
  onConfirmOpen: () => void;
  onConfirmClose: () => void;
  serverAction: (prev: MenuActionState, formData: FormData) => Promise<MenuActionState>;
  hiddenFields: Record<string, string>;
  idleLabel: string;
  confirmLabel: string;
  pendingLabel: string;
  confirmPrompt?: string;
  idleClassName?: string;
  confirmClassName?: string;
  confirmFormClassName?: string;
  mode?: "both" | "confirm-only";
  onSuccess?: () => void;
}) {
  const [state, action, pending] = useActionState(
    async (prev: MenuActionState, fd: FormData) => {
      const res = await serverAction(prev, fd);
      if (res.success) {
        onConfirmClose();
        onSuccess?.();
      }
      return res;
    },
    initial
  );

  if (!isConfirming) {
    if (mode === "confirm-only") return null;
    return (
      <div style={{ display: "inline-grid", gap: 4 }}>
        <button type="button" className={idleClassName} onClick={onConfirmOpen}>
          {idleLabel}
        </button>
        {state.error ? <StatusAlert error={state.error} success={null} /> : null}
      </div>
    );
  }

  return (
    <form
      action={action}
      className={confirmFormClassName}
      style={confirmFormClassName ? undefined : { display: "grid", gap: 6 }}
    >
      {Object.entries(hiddenFields).map(([key, val]) => (
        <input key={key} type="hidden" name={key} value={val} />
      ))}
      {confirmPrompt ? (
        <p style={{ margin: 0, fontSize: 14 }}>{confirmPrompt}</p>
      ) : null}
      <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <button type="submit" className={confirmClassName} disabled={pending}>
          {pending ? pendingLabel : confirmLabel}
        </button>
        <button
          type="button"
          className="rp-btn rp-btn-sm"
          disabled={pending}
          onClick={onConfirmClose}
        >
          Cancel
        </button>
      </div>
      {state.error ? <StatusAlert error={state.error} success={null} /> : null}
    </form>
  );
}

export function CreateComboForm() {
  const [state, action, pending] = useActionState(createComboAction, initial);
  return (
    <form action={action} style={{ display: "grid", gap: 12 }}>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor="combo-name" className="rp-label">
          Name
        </label>
        <input id="combo-name" name="name" className="rp-input" required />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor="combo-price" className="rp-label">
            Price (₹)
          </label>
          <input
            id="combo-price"
            name="price"
            type="text"
            inputMode="decimal"
            placeholder="e.g. 280 or 280.50"
            className="rp-input rp-mono"
            required
          />
        </div>
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor="combo-gst" className="rp-label">
            GST (%)
          </label>
          <input
            id="combo-gst"
            name="gstPercent"
            type="text"
            inputMode="decimal"
            defaultValue="5"
            placeholder="e.g. 5 or 18"
            className="rp-input rp-mono"
            required
          />
        </div>
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
        <input name="isVeg" type="checkbox" defaultChecked /> Veg
      </label>
      <StatusAlert error={state.error} success={state.success} />
      <button type="submit" className="rp-btn rp-btn-primary" disabled={pending}>
        {pending ? "Creating..." : "Create Combo"}
      </button>
    </form>
  );
}

export function AddComboItemForm({
  comboId,
  items,
  variants,
}: {
  comboId: string;
  items: Array<{ id: string; name: string }>;
  variants: Array<{ id: string; item_id: string; name: string }>;
}) {
  const [state, action, pending] = useActionState(addComboItemAction, initial);
  const [selectedItemId, setSelectedItemId] = useState(items[0]?.id ?? "");

  if (items.length === 0) {
    return (
      <p className="rp-muted" style={{ margin: 0 }}>
        Create a menu item first.
      </p>
    );
  }

  const itemVariants = variants.filter((v) => v.item_id === selectedItemId);

  return (
    <form action={action} style={{ display: "grid", gap: 10 }}>
      <input type="hidden" name="comboId" value={comboId} />
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor={`ci-item-${comboId}`} className="rp-label">
          Item
        </label>
        <select
          id={`ci-item-${comboId}`}
          name="itemId"
          value={selectedItemId}
          onChange={(e) => setSelectedItemId(e.target.value)}
          className="rp-select rp-select-sm"
          required
        >
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 100px", gap: 8 }}>
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor={`ci-var-${comboId}`} className="rp-label">
            {itemVariants.length > 0 ? "Variant (required)" : "Variant (optional)"}
          </label>
          <select
            id={`ci-var-${comboId}`}
            name="variantId"
            defaultValue=""
            className="rp-select rp-select-sm"
            required={itemVariants.length > 0}
          >
            <option value="">
              {itemVariants.length > 0 ? "Select a variant..." : "No variant"}
            </option>
            {itemVariants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>
        <div className="rp-field" style={{ marginBottom: 0 }}>
          <label htmlFor={`ci-qty-${comboId}`} className="rp-label">
            Qty
          </label>
          <input
            id={`ci-qty-${comboId}`}
            name="quantity"
            type="number"
            min={1}
            defaultValue={1}
            className="rp-input rp-input-sm rp-mono"
            required
          />
        </div>
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button type="submit" className="rp-btn rp-btn-sm" disabled={pending}>
        {pending ? "Adding..." : "Add to Combo"}
      </button>
    </form>
  );
}

export function ItemOverrideForm({
  outlets,
  items,
}: {
  outlets: Array<{ id: string; name: string }>;
  items: Array<{ id: string; name: string }>;
}) {
  const [state, action, pending] = useActionState(upsertItemOverrideAction, initial);
  if (items.length === 0) {
    return (
      <p className="rp-muted" style={{ margin: 0 }}>
        Create a menu item first.
      </p>
    );
  }
  return (
    <form action={action} style={{ display: "grid", gap: 12 }}>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor="ov-outlet" className="rp-label">
          Outlet
        </label>
        <select id="ov-outlet" name="outletId" className="rp-select" required>
          {outlets.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor="ov-item" className="rp-label">
          Item
        </label>
        <select id="ov-item" name="itemId" className="rp-select" required>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor="ov-price" className="rp-label">
          Override Price (₹, blank = base price)
        </label>
        <input
          id="ov-price"
          name="price"
          type="text"
          inputMode="decimal"
          placeholder="Leave blank for base price"
          className="rp-input rp-mono"
        />
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
        <input name="isAvailable" type="checkbox" defaultChecked /> Available at this outlet
      </label>
      <StatusAlert error={state.error} success={state.success} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary"
        disabled={pending || outlets.length === 0}
      >
        {pending ? "Saving..." : "Save Outlet Override"}
      </button>
    </form>
  );
}

export function VariantOverrideForm({
  outlets,
  variants,
  itemNamesById,
}: {
  outlets: Array<{ id: string; name: string }>;
  variants: Array<{ id: string; item_id: string; name: string }>;
  itemNamesById: Record<string, string>;
}) {
  const [state, action, pending] = useActionState(upsertVariantOverrideAction, initial);
  if (variants.length === 0) {
    return (
      <p className="rp-muted" style={{ margin: 0 }}>
        Create an item variant first.
      </p>
    );
  }
  return (
    <form action={action} style={{ display: "grid", gap: 12 }}>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor="vov-outlet" className="rp-label">
          Outlet
        </label>
        <select id="vov-outlet" name="outletId" className="rp-select" required>
          {outlets.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor="vov-var" className="rp-label">
          Variant
        </label>
        <select id="vov-var" name="variantId" className="rp-select" required>
          {variants.map((v) => {
            const itemName = itemNamesById[v.item_id];
            return (
              <option key={v.id} value={v.id}>
                {itemName ? `${itemName} — ${v.name}` : v.name}
              </option>
            );
          })}
        </select>
      </div>
      <div className="rp-field" style={{ marginBottom: 0 }}>
        <label htmlFor="vov-price" className="rp-label">
          Override Price (₹, blank = base price)
        </label>
        <input
          id="vov-price"
          name="price"
          type="text"
          inputMode="decimal"
          placeholder="Leave blank for base price"
          className="rp-input rp-mono"
        />
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary"
        disabled={pending || outlets.length === 0}
      >
        {pending ? "Saving..." : "Save Variant Override"}
      </button>
    </form>
  );
}
