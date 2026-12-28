"use client";

import { useActionState } from "react";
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
    <form action={action} className="rp-card">
      <h3 className="rp-h2" style={{ marginBottom: 10 }}>
        Add Category
      </h3>
      <div className="rp-field">
        <label htmlFor="cat-name" className="rp-label">
          Name
        </label>
        <input id="cat-name" name="name" className="rp-input rp-input-sm" required />
      </div>
      <div className="rp-field">
        <label htmlFor="cat-sort" className="rp-label">
          Sort Order
        </label>
        <input
          id="cat-sort"
          name="sortOrder"
          type="number"
          defaultValue={0}
          min={0}
          className="rp-input rp-input-sm rp-mono"
        />
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button type="submit" className="rp-btn rp-btn-primary rp-btn-sm" disabled={pending}>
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
  return (
    <form action={action} className="rp-card">
      <h3 className="rp-h2" style={{ marginBottom: 10 }}>
        Add Menu Item
      </h3>
      <div className="rp-field">
        <label htmlFor="item-cat" className="rp-label">
          Category
        </label>
        <select id="item-cat" name="categoryId" className="rp-select rp-select-sm" required>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field">
        <label htmlFor="item-name" className="rp-label">
          Name
        </label>
        <input id="item-name" name="name" className="rp-input rp-input-sm" required />
      </div>
      <div className="rp-field">
        <label htmlFor="item-desc" className="rp-label">
          Description
        </label>
        <input id="item-desc" name="description" className="rp-input rp-input-sm" />
      </div>
      <div className="rp-field">
        <label htmlFor="item-price" className="rp-label">
          Base Price (₹, GST-excl.)
        </label>
        <input
          id="item-price"
          name="basePrice"
          type="text"
          inputMode="decimal"
          placeholder="e.g. 220 or 220.50"
          className="rp-input rp-input-sm rp-mono"
          required
        />
      </div>
      <div className="rp-field">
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
          className="rp-input rp-input-sm rp-mono"
          required
        />
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12, fontSize: 13 }}>
        <input name="isVeg" type="checkbox" defaultChecked /> Veg
      </label>
      <StatusAlert error={state.error} success={state.success} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary rp-btn-sm"
        disabled={pending || categories.length === 0}
      >
        {pending ? "Creating..." : "Create Item"}
      </button>
    </form>
  );
}

export function CreateVariantForm({
  items,
}: {
  items: Array<{ id: string; name: string }>;
}) {
  const [state, action, pending] = useActionState(createVariantAction, initial);
  return (
    <form action={action} className="rp-card">
      <h3 className="rp-h2" style={{ marginBottom: 10 }}>
        Add Variant
      </h3>
      <div className="rp-field">
        <label htmlFor="var-item" className="rp-label">
          Item
        </label>
        <select id="var-item" name="itemId" className="rp-select rp-select-sm" required>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field">
        <label htmlFor="var-name" className="rp-label">
          Variant Name
        </label>
        <input id="var-name" name="name" className="rp-input rp-input-sm" required />
      </div>
      <div className="rp-field">
        <label htmlFor="var-price" className="rp-label">
          Price (₹)
        </label>
        <input
          id="var-price"
          name="price"
          type="text"
          inputMode="decimal"
          placeholder="e.g. 220 or 220.50"
          className="rp-input rp-input-sm rp-mono"
          required
        />
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary rp-btn-sm"
        disabled={pending || items.length === 0}
      >
        {pending ? "Creating..." : "Create Variant"}
      </button>
    </form>
  );
}

export function CreateModifierGroupForm() {
  const [state, action, pending] = useActionState(createModifierGroupAction, initial);
  return (
    <form action={action} className="rp-card">
      <h3 className="rp-h2" style={{ marginBottom: 10 }}>
        Add Modifier Group
      </h3>
      <div className="rp-field">
        <label htmlFor="mg-name" className="rp-label">
          Name
        </label>
        <input id="mg-name" name="name" className="rp-input rp-input-sm" required />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="rp-field">
          <label htmlFor="mg-min" className="rp-label">
            Min Select
          </label>
          <input
            id="mg-min"
            name="minSelect"
            type="number"
            min={0}
            defaultValue={0}
            className="rp-input rp-input-sm rp-mono"
            required
          />
        </div>
        <div className="rp-field">
          <label htmlFor="mg-max" className="rp-label">
            Max Select
          </label>
          <input
            id="mg-max"
            name="maxSelect"
            type="number"
            min={1}
            defaultValue={1}
            className="rp-input rp-input-sm rp-mono"
            required
          />
        </div>
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button type="submit" className="rp-btn rp-btn-primary rp-btn-sm" disabled={pending}>
        {pending ? "Creating..." : "Create Modifier Group"}
      </button>
    </form>
  );
}

export function CreateModifierForm({
  groups,
}: {
  groups: Array<{ id: string; name: string }>;
}) {
  const [state, action, pending] = useActionState(createModifierAction, initial);
  return (
    <form action={action} className="rp-card">
      <h3 className="rp-h2" style={{ marginBottom: 10 }}>
        Add Modifier
      </h3>
      <div className="rp-field">
        <label htmlFor="mod-group" className="rp-label">
          Group
        </label>
        <select id="mod-group" name="groupId" className="rp-select rp-select-sm" required>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field">
        <label htmlFor="mod-name" className="rp-label">
          Name
        </label>
        <input id="mod-name" name="name" className="rp-input rp-input-sm" required />
      </div>
      <div className="rp-field">
        <label htmlFor="mod-delta" className="rp-label">
          Price Delta (₹)
        </label>
        <input
          id="mod-delta"
          name="priceDelta"
          type="text"
          inputMode="decimal"
          defaultValue="0"
          placeholder="e.g. 0 or 20.50"
          className="rp-input rp-input-sm rp-mono"
          required
        />
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary rp-btn-sm"
        disabled={pending || groups.length === 0}
      >
        {pending ? "Creating..." : "Create Modifier"}
      </button>
    </form>
  );
}

export function LinkItemModifierGroupForm({
  items,
  groups,
}: {
  items: Array<{ id: string; name: string }>;
  groups: Array<{ id: string; name: string }>;
}) {
  const [state, action, pending] = useActionState(linkItemModifierGroupAction, initial);
  return (
    <form action={action} className="rp-card">
      <h3 className="rp-h2" style={{ marginBottom: 10 }}>
        Link Modifier Group to Item
      </h3>
      <div className="rp-field">
        <label htmlFor="link-item" className="rp-label">
          Item
        </label>
        <select id="link-item" name="itemId" className="rp-select rp-select-sm" required>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field">
        <label htmlFor="link-group" className="rp-label">
          Group
        </label>
        <select id="link-group" name="groupId" className="rp-select rp-select-sm" required>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary rp-btn-sm"
        disabled={pending || items.length === 0 || groups.length === 0}
      >
        {pending ? "Linking..." : "Link Group"}
      </button>
    </form>
  );
}

export function CreateComboForm() {
  const [state, action, pending] = useActionState(createComboAction, initial);
  return (
    <form action={action} className="rp-card">
      <h3 className="rp-h2" style={{ marginBottom: 10 }}>
        Add Combo
      </h3>
      <div className="rp-field">
        <label htmlFor="combo-name" className="rp-label">
          Name
        </label>
        <input id="combo-name" name="name" className="rp-input rp-input-sm" required />
      </div>
      <div className="rp-field">
        <label htmlFor="combo-price" className="rp-label">
          Price (₹)
        </label>
        <input
          id="combo-price"
          name="price"
          type="text"
          inputMode="decimal"
          placeholder="e.g. 280 or 280.50"
          className="rp-input rp-input-sm rp-mono"
          required
        />
      </div>
      <div className="rp-field">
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
          className="rp-input rp-input-sm rp-mono"
          required
        />
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12, fontSize: 13 }}>
        <input name="isVeg" type="checkbox" defaultChecked /> Veg
      </label>
      <StatusAlert error={state.error} success={state.success} />
      <button type="submit" className="rp-btn rp-btn-primary rp-btn-sm" disabled={pending}>
        {pending ? "Creating..." : "Create Combo"}
      </button>
    </form>
  );
}

export function AddComboItemForm({
  combos,
  items,
  variants,
}: {
  combos: Array<{ id: string; name: string }>;
  items: Array<{ id: string; name: string }>;
  variants: Array<{ id: string; item_id: string; name: string }>;
}) {
  const [state, action, pending] = useActionState(addComboItemAction, initial);
  return (
    <form action={action} className="rp-card">
      <h3 className="rp-h2" style={{ marginBottom: 10 }}>
        Add Item to Combo
      </h3>
      <div className="rp-field">
        <label htmlFor="ci-combo" className="rp-label">
          Combo
        </label>
        <select id="ci-combo" name="comboId" className="rp-select rp-select-sm" required>
          {combos.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field">
        <label htmlFor="ci-item" className="rp-label">
          Item
        </label>
        <select id="ci-item" name="itemId" className="rp-select rp-select-sm" required>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field">
        <label htmlFor="ci-var" className="rp-label">
          Variant (optional)
        </label>
        <select id="ci-var" name="variantId" defaultValue="" className="rp-select rp-select-sm">
          <option value="">No variant</option>
          {variants.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field">
        <label htmlFor="ci-qty" className="rp-label">
          Qty
        </label>
        <input
          id="ci-qty"
          name="quantity"
          type="number"
          min={1}
          defaultValue={1}
          className="rp-input rp-input-sm rp-mono"
          required
        />
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary rp-btn-sm"
        disabled={pending || combos.length === 0 || items.length === 0}
      >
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
  return (
    <form action={action} className="rp-card-strong">
      <h3 className="rp-h2" style={{ marginBottom: 10 }}>
        Outlet Item Override
      </h3>
      <div className="rp-field">
        <label htmlFor="ov-outlet" className="rp-label">
          Outlet
        </label>
        <select id="ov-outlet" name="outletId" className="rp-select rp-select-sm" required>
          {outlets.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field">
        <label htmlFor="ov-item" className="rp-label">
          Item
        </label>
        <select id="ov-item" name="itemId" className="rp-select rp-select-sm" required>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field">
        <label htmlFor="ov-price" className="rp-label">
          Override Price (₹, blank = base price)
        </label>
        <input
          id="ov-price"
          name="price"
          type="text"
          inputMode="decimal"
          placeholder="Leave blank for base price"
          className="rp-input rp-input-sm rp-mono"
        />
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12, fontSize: 13 }}>
        <input name="isAvailable" type="checkbox" defaultChecked /> Available at this outlet
      </label>
      <StatusAlert error={state.error} success={state.success} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary rp-btn-full"
        disabled={pending || outlets.length === 0 || items.length === 0}
      >
        {pending ? "Saving..." : "Save Outlet Override"}
      </button>
    </form>
  );
}

export function VariantOverrideForm({
  outlets,
  variants,
}: {
  outlets: Array<{ id: string; name: string }>;
  variants: Array<{ id: string; name: string }>;
}) {
  const [state, action, pending] = useActionState(upsertVariantOverrideAction, initial);
  return (
    <form action={action} className="rp-card-strong">
      <h3 className="rp-h2" style={{ marginBottom: 10 }}>
        Outlet Variant Price Override
      </h3>
      <div className="rp-field">
        <label htmlFor="vov-outlet" className="rp-label">
          Outlet
        </label>
        <select id="vov-outlet" name="outletId" className="rp-select rp-select-sm" required>
          {outlets.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field">
        <label htmlFor="vov-var" className="rp-label">
          Variant
        </label>
        <select id="vov-var" name="variantId" className="rp-select rp-select-sm" required>
          {variants.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rp-field">
        <label htmlFor="vov-price" className="rp-label">
          Override Price (₹, blank = base price)
        </label>
        <input
          id="vov-price"
          name="price"
          type="text"
          inputMode="decimal"
          placeholder="Leave blank for base price"
          className="rp-input rp-input-sm rp-mono"
        />
      </div>
      <StatusAlert error={state.error} success={state.success} />
      <button
        type="submit"
        className="rp-btn rp-btn-primary rp-btn-full"
        disabled={pending || outlets.length === 0 || variants.length === 0}
      >
        {pending ? "Saving..." : "Save Variant Override"}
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
    <form
      action={action}
      style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 6 }}
    >
      <input type="hidden" name="itemId" value={item.id} />
      <input
        name="name"
        defaultValue={item.name}
        aria-label="Item name"
        className="rp-input rp-input-sm"
        style={{ width: 150 }}
        required
      />
      <input
        name="basePrice"
        type="text"
        inputMode="decimal"
        defaultValue={formatPaiseToRupeesInput(item.base_price_paise)}
        aria-label="Item price (₹)"
        className="rp-input rp-input-sm rp-mono"
        style={{ width: 100 }}
        required
      />
      <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12 }}>
        <input name="isAvailable" type="checkbox" defaultChecked={item.is_available} /> Available
      </label>
      <button type="submit" className="rp-btn rp-btn-sm" disabled={pending}>
        {pending ? "Saving..." : "Save Item"}
      </button>
      <StatusAlert error={state.error} success={state.success} />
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
      style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 4 }}
    >
      <input type="hidden" name="variantId" value={variant.id} />
      <span style={{ fontSize: 12, fontWeight: 600 }}>{variant.name}:</span>
      <input
        name="price"
        type="text"
        inputMode="decimal"
        defaultValue={formatPaiseToRupeesInput(variant.price_paise)}
        aria-label={`${variant.name} price (₹)`}
        className="rp-input rp-input-sm rp-mono"
        style={{ width: 100 }}
        required
      />
      <button type="submit" className="rp-btn rp-btn-sm" disabled={pending}>
        {pending ? "Saving..." : "Save Variant"}
      </button>
      <StatusAlert error={state.error} success={state.success} />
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
    <form
      action={action}
      style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 4 }}
    >
      <input type="hidden" name="modifierId" value={modifier.id} />
      <input
        name="name"
        defaultValue={modifier.name}
        aria-label="Modifier name"
        className="rp-input rp-input-sm"
        style={{ width: 140 }}
        required
      />
      <input
        name="priceDelta"
        type="text"
        inputMode="decimal"
        defaultValue={formatPaiseToRupeesInput(modifier.price_delta_paise)}
        aria-label="Modifier price delta (₹)"
        className="rp-input rp-input-sm rp-mono"
        style={{ width: 90 }}
        required
      />
      <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12 }}>
        <input name="isAvailable" type="checkbox" defaultChecked={modifier.is_available} /> Available
      </label>
      <button type="submit" className="rp-btn rp-btn-sm" disabled={pending}>
        {pending ? "Saving..." : "Save Modifier"}
      </button>
      <StatusAlert error={state.error} success={state.success} />
    </form>
  );
}
