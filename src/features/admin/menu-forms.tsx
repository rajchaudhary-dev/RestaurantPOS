"use client";

import { useActionState } from "react";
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

function FormStatus({ state }: { state: MenuActionState }) {
  return (
    <>
      {state.error ? <p role="alert">{state.error}</p> : null}
      {state.success ? <p>{state.success}</p> : null}
    </>
  );
}

export function CreateCategoryForm() {
  const [state, action, pending] = useActionState(createCategoryAction, initial);
  return (
    <form action={action}>
      <h3>Add Category</h3>
      <label htmlFor="cat-name">Name</label>
      <input id="cat-name" name="name" required />
      <label htmlFor="cat-sort">Sort Order</label>
      <input id="cat-sort" name="sortOrder" type="number" defaultValue={0} min={0} />
      <FormStatus state={state} />
      <button type="submit" disabled={pending}>Create Category</button>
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
    <form action={action}>
      <h3>Add Menu Item</h3>
      <label htmlFor="item-cat">Category</label>
      <select id="item-cat" name="categoryId" required>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
      <label htmlFor="item-name">Name</label>
      <input id="item-name" name="name" required />
      <label htmlFor="item-desc">Description</label>
      <input id="item-desc" name="description" />
      <label htmlFor="item-price">Base Price (paise, GST-excl.)</label>
      <input id="item-price" name="basePricePaise" type="number" min={0} required />
      <label htmlFor="item-gst">GST (bps, e.g. 500 = 5%)</label>
      <input id="item-gst" name="gstRateBps" type="number" min={0} max={10000} defaultValue={500} required />
      <label>
        <input name="isVeg" type="checkbox" defaultChecked /> Veg
      </label>
      <FormStatus state={state} />
      <button type="submit" disabled={pending || categories.length === 0}>Create Item</button>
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
    <form action={action}>
      <h3>Add Variant</h3>
      <label htmlFor="var-item">Item</label>
      <select id="var-item" name="itemId" required>
        {items.map((i) => (
          <option key={i.id} value={i.id}>{i.name}</option>
        ))}
      </select>
      <label htmlFor="var-name">Variant Name</label>
      <input id="var-name" name="name" required />
      <label htmlFor="var-price">Price (paise)</label>
      <input id="var-price" name="pricePaise" type="number" min={0} required />
      <FormStatus state={state} />
      <button type="submit" disabled={pending || items.length === 0}>Create Variant</button>
    </form>
  );
}

export function CreateModifierGroupForm() {
  const [state, action, pending] = useActionState(createModifierGroupAction, initial);
  return (
    <form action={action}>
      <h3>Add Modifier Group</h3>
      <label htmlFor="mg-name">Name</label>
      <input id="mg-name" name="name" required />
      <label htmlFor="mg-min">Min Select</label>
      <input id="mg-min" name="minSelect" type="number" min={0} defaultValue={0} required />
      <label htmlFor="mg-max">Max Select</label>
      <input id="mg-max" name="maxSelect" type="number" min={1} defaultValue={1} required />
      <FormStatus state={state} />
      <button type="submit" disabled={pending}>Create Modifier Group</button>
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
    <form action={action}>
      <h3>Add Modifier</h3>
      <label htmlFor="mod-group">Group</label>
      <select id="mod-group" name="groupId" required>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>{g.name}</option>
        ))}
      </select>
      <label htmlFor="mod-name">Name</label>
      <input id="mod-name" name="name" required />
      <label htmlFor="mod-delta">Price Delta (paise)</label>
      <input id="mod-delta" name="priceDeltaPaise" type="number" min={0} defaultValue={0} required />
      <FormStatus state={state} />
      <button type="submit" disabled={pending || groups.length === 0}>Create Modifier</button>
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
    <form action={action}>
      <h3>Link Modifier Group to Item</h3>
      <label htmlFor="link-item">Item</label>
      <select id="link-item" name="itemId" required>
        {items.map((i) => (
          <option key={i.id} value={i.id}>{i.name}</option>
        ))}
      </select>
      <label htmlFor="link-group">Group</label>
      <select id="link-group" name="groupId" required>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>{g.name}</option>
        ))}
      </select>
      <FormStatus state={state} />
      <button type="submit" disabled={pending || items.length === 0 || groups.length === 0}>
        Link Group
      </button>
    </form>
  );
}

export function CreateComboForm() {
  const [state, action, pending] = useActionState(createComboAction, initial);
  return (
    <form action={action}>
      <h3>Add Combo</h3>
      <label htmlFor="combo-name">Name</label>
      <input id="combo-name" name="name" required />
      <label htmlFor="combo-price">Price (paise)</label>
      <input id="combo-price" name="pricePaise" type="number" min={0} required />
      <label htmlFor="combo-gst">GST (bps)</label>
      <input id="combo-gst" name="gstRateBps" type="number" min={0} max={10000} defaultValue={500} required />
      <label>
        <input name="isVeg" type="checkbox" defaultChecked /> Veg
      </label>
      <FormStatus state={state} />
      <button type="submit" disabled={pending}>Create Combo</button>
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
    <form action={action}>
      <h3>Add Item to Combo</h3>
      <label htmlFor="ci-combo">Combo</label>
      <select id="ci-combo" name="comboId" required>
        {combos.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
      <label htmlFor="ci-item">Item</label>
      <select id="ci-item" name="itemId" required>
        {items.map((i) => (
          <option key={i.id} value={i.id}>{i.name}</option>
        ))}
      </select>
      <label htmlFor="ci-var">Variant (optional)</label>
      <select id="ci-var" name="variantId" defaultValue="">
        <option value="">No variant</option>
        {variants.map((v) => (
          <option key={v.id} value={v.id}>{v.name}</option>
        ))}
      </select>
      <label htmlFor="ci-qty">Qty</label>
      <input id="ci-qty" name="quantity" type="number" min={1} defaultValue={1} required />
      <FormStatus state={state} />
      <button type="submit" disabled={pending || combos.length === 0 || items.length === 0}>
        Add to Combo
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
    <form action={action}>
      <h3>Outlet Item Override</h3>
      <label htmlFor="ov-outlet">Outlet</label>
      <select id="ov-outlet" name="outletId" required>
        {outlets.map((o) => (
          <option key={o.id} value={o.id}>{o.name}</option>
        ))}
      </select>
      <label htmlFor="ov-item">Item</label>
      <select id="ov-item" name="itemId" required>
        {items.map((i) => (
          <option key={i.id} value={i.id}>{i.name}</option>
        ))}
      </select>
      <label htmlFor="ov-price">Override Price (paise, blank = base)</label>
      <input id="ov-price" name="pricePaise" type="number" min={0} />
      <label>
        <input name="isAvailable" type="checkbox" defaultChecked /> Available
      </label>
      <FormStatus state={state} />
      <button type="submit" disabled={pending || outlets.length === 0 || items.length === 0}>
        Save Item Override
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
    <form action={action}>
      <h3>Outlet Variant Price Override</h3>
      <label htmlFor="vov-outlet">Outlet</label>
      <select id="vov-outlet" name="outletId" required>
        {outlets.map((o) => (
          <option key={o.id} value={o.id}>{o.name}</option>
        ))}
      </select>
      <label htmlFor="vov-var">Variant</label>
      <select id="vov-var" name="variantId" required>
        {variants.map((v) => (
          <option key={v.id} value={v.id}>{v.name}</option>
        ))}
      </select>
      <label htmlFor="vov-price">Override Price (paise, blank = base)</label>
      <input id="vov-price" name="pricePaise" type="number" min={0} />
      <FormStatus state={state} />
      <button type="submit" disabled={pending || outlets.length === 0 || variants.length === 0}>
        Save Variant Override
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
    <form action={action}>
      <input type="hidden" name="itemId" value={item.id} />
      <input name="name" defaultValue={item.name} aria-label="Item name" required />
      <input
        name="basePricePaise"
        type="number"
        min={0}
        defaultValue={item.base_price_paise}
        aria-label="Item price (paise)"
        required
      />
      <label>
        <input name="isAvailable" type="checkbox" defaultChecked={item.is_available} /> Available
      </label>
      <button type="submit" disabled={pending}>Save Item</button>
      <FormStatus state={state} />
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
    <form action={action}>
      <input type="hidden" name="variantId" value={variant.id} />
      <span>{variant.name}: </span>
      <input
        name="pricePaise"
        type="number"
        min={0}
        defaultValue={variant.price_paise}
        aria-label={`${variant.name} price (paise)`}
        required
      />
      <button type="submit" disabled={pending}>Save Variant</button>
      <FormStatus state={state} />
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
    <form action={action}>
      <input type="hidden" name="modifierId" value={modifier.id} />
      <input name="name" defaultValue={modifier.name} aria-label="Modifier name" required />
      <input
        name="priceDeltaPaise"
        type="number"
        min={0}
        defaultValue={modifier.price_delta_paise}
        aria-label="Modifier price delta (paise)"
        required
      />
      <label>
        <input name="isAvailable" type="checkbox" defaultChecked={modifier.is_available} /> Available
      </label>
      <button type="submit" disabled={pending}>Save Modifier</button>
      <FormStatus state={state} />
    </form>
  );
}
