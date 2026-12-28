"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatGstBps, formatPaise } from "@/shared/money/units";
import { VegDot } from "@/shared/ui/veg-dot";
import {
  deleteModifierAction,
  deleteModifierGroupAction,
  removeComboItemAction,
} from "./menu-actions";
import {
  AddComboItemForm,
  ConfirmActionButton,
  CreateCategoryForm,
  CreateComboForm,
  CreateItemForm,
  CreateModifierForm,
  CreateModifierGroupForm,
  CreateVariantForm,
  EditItemForm,
  EditModifierForm,
  EditVariantForm,
  ItemOverrideForm,
  LinkItemModifierGroupForm,
  VariantOverrideForm,
} from "./menu-forms";

type TabId = "items" | "categories" | "modifiers" | "combos" | "overrides";

type DialogState =
  | null
  | { kind: "add-item" }
  | { kind: "edit-item"; itemId: string }
  | { kind: "add-category" }
  | { kind: "add-modifier-group" }
  | { kind: "manage-modifier-group"; groupId: string }
  | { kind: "add-combo" }
  | { kind: "manage-combo"; comboId: string }
  | { kind: "add-item-override" }
  | { kind: "add-variant-override" };

export interface MenuWorkspaceProps {
  isOwner: boolean;
  categories: Array<{ id: string; name: string; sort_order: number }>;
  items: Array<{
    id: string;
    category_id: string;
    name: string;
    description: string;
    base_price_paise: number;
    gst_rate_bps: number;
    is_veg: boolean;
    is_available: boolean;
  }>;
  variants: Array<{
    id: string;
    item_id: string;
    name: string;
    price_paise: number;
    sort_order: number;
  }>;
  modifierGroups: Array<{
    id: string;
    name: string;
    min_select: number;
    max_select: number;
  }>;
  modifiers: Array<{
    id: string;
    group_id: string;
    name: string;
    price_delta_paise: number;
    is_available: boolean;
  }>;
  itemModifierGroups: Array<{ item_id: string; group_id: string }>;
  combos: Array<{
    id: string;
    name: string;
    price_paise: number;
    gst_rate_bps: number;
    is_veg: boolean;
    is_available: boolean;
  }>;
  comboItems: Array<{
    combo_id: string;
    item_id: string;
    variant_id: string | null;
    quantity: number;
  }>;
  outlets: Array<{ id: string; name: string }>;
  itemOverrides: Array<{
    outlet_id: string;
    item_id: string;
    price_paise: number | null;
    is_available: boolean;
  }>;
  variantOverrides: Array<{
    outlet_id: string;
    variant_id: string;
    price_paise: number | null;
  }>;
}

function MenuDialog({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open) {
      if (!el.open) {
        if (typeof el.showModal === "function") {
          el.showModal();
        } else {
          el.setAttribute("open", "");
        }
      }
    } else if (el.open) {
      if (typeof el.close === "function") {
        el.close();
      } else {
        el.removeAttribute("open");
      }
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      className="rp-dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="rp-dialog-header">
        <h2 className="rp-h2">{title}</h2>
        <button
          type="button"
          className="rp-btn rp-btn-sm"
          onClick={onClose}
          aria-label="Close dialog"
        >
          Close
        </button>
      </div>
      <div className="rp-dialog-body">{children}</div>
    </dialog>
  );
}

export function MenuWorkspace(props: MenuWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<TabId>("items");
  const [dialog, setDialog] = useState<DialogState>(null);
  const [confirmTarget, setConfirmTarget] = useState<string | null>(null);

  const closeDialog = () => {
    setDialog(null);
    setConfirmTarget(null);
  };

  const outletNameById = new Map(props.outlets.map((o) => [o.id, o.name]));
  const categoryNameById = new Map(props.categories.map((c) => [c.id, c.name]));
  const itemById = new Map(props.items.map((i) => [i.id, i]));
  const itemNamesById = Object.fromEntries(props.items.map((i) => [i.id, i.name]));
  const variantById = new Map(props.variants.map((v) => [v.id, v]));
  const groupById = new Map(props.modifierGroups.map((g) => [g.id, g]));

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: "items", label: `Items (${props.items.length})` },
    { id: "categories", label: `Categories (${props.categories.length})` },
    { id: "modifiers", label: `Modifiers (${props.modifierGroups.length})` },
    { id: "combos", label: `Combos (${props.combos.length})` },
    {
      id: "overrides",
      label: `Outlet Overrides (${
        props.itemOverrides.length + props.variantOverrides.length
      })`,
    },
  ];

  const editingItem =
    dialog?.kind === "edit-item" ? itemById.get(dialog.itemId) ?? null : null;
  const managingGroup =
    dialog?.kind === "manage-modifier-group"
      ? groupById.get(dialog.groupId) ?? null
      : null;
  const managingCombo =
    dialog?.kind === "manage-combo"
      ? props.combos.find((c) => c.id === dialog.comboId) ?? null
      : null;

  return (
    <div className="rp-menu-workspace">
      <div className="rp-tabs" role="tablist" aria-label="Menu sections">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`rp-tab ${activeTab === tab.id ? "rp-tab-active" : ""}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ITEMS TAB */}
      {activeTab === "items" ? (
        <section className="rp-card" role="tabpanel" aria-label="Items">
          <div className="rp-label-row" style={{ marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
            <h2 className="rp-h2">Items ({props.items.length})</h2>
            {props.isOwner ? (
              <button
                type="button"
                className="rp-btn rp-btn-primary rp-btn-sm"
                onClick={() => setDialog({ kind: "add-item" })}
              >
                Add Item
              </button>
            ) : null}
          </div>

          {props.items.length === 0 ? (
            <p className="rp-muted" style={{ margin: 0 }}>
              No menu items yet.
            </p>
          ) : (
            <div className="rp-table-wrap">
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Category</th>
                    <th className="rp-num">Base Price</th>
                    <th className="rp-num">GST</th>
                    <th>Status</th>
                    {props.isOwner ? <th className="rp-num">Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {props.items.map((item) => {
                    const itemVariants = props.variants.filter((v) => v.item_id === item.id);
                    const linkedGroups = props.itemModifierGroups
                      .filter((l) => l.item_id === item.id)
                      .map((l) => groupById.get(l.group_id)?.name)
                      .filter((n): n is string => Boolean(n));

                    return (
                      <tr key={item.id}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <VegDot isVeg={item.is_veg} />
                            <strong>{item.name}</strong>
                          </div>
                          {itemVariants.length > 0 ? (
                            <div className="rp-muted">
                              Variants:{" "}
                              {itemVariants
                                .map((v) => `${v.name} (${formatPaise(v.price_paise)})`)
                                .join(", ")}
                            </div>
                          ) : null}
                          {linkedGroups.length > 0 ? (
                            <div className="rp-muted">
                              Modifiers: {linkedGroups.join(", ")}
                            </div>
                          ) : null}
                        </td>
                        <td>{categoryNameById.get(item.category_id) ?? "—"}</td>
                        <td className="rp-mono rp-num">
                          {formatPaise(item.base_price_paise)}
                        </td>
                        <td className="rp-mono rp-num">{formatGstBps(item.gst_rate_bps)}</td>
                        <td>
                          <span
                            className={`rp-badge ${
                              item.is_available ? "rp-badge-success" : "rp-badge-error"
                            }`}
                          >
                            {item.is_available ? "Available" : "86'd"}
                          </span>
                        </td>
                        {props.isOwner ? (
                          <td className="rp-num">
                            <button
                              type="button"
                              className="rp-btn rp-btn-sm"
                              onClick={() => setDialog({ kind: "edit-item", itemId: item.id })}
                            >
                              Edit
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {/* CATEGORIES TAB */}
      {activeTab === "categories" ? (
        <section className="rp-card" role="tabpanel" aria-label="Categories">
          <div className="rp-label-row" style={{ marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
            <h2 className="rp-h2">Categories ({props.categories.length})</h2>
            {props.isOwner ? (
              <button
                type="button"
                className="rp-btn rp-btn-primary rp-btn-sm"
                onClick={() => setDialog({ kind: "add-category" })}
              >
                Add Category
              </button>
            ) : null}
          </div>

          {props.categories.length === 0 ? (
            <p className="rp-muted" style={{ margin: 0 }}>
              No categories yet.
            </p>
          ) : (
            <div className="rp-table-wrap">
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th className="rp-num">Sort Order</th>
                    <th className="rp-num">Items</th>
                  </tr>
                </thead>
                <tbody>
                  {props.categories.map((cat) => {
                    const count = props.items.filter((i) => i.category_id === cat.id).length;
                    return (
                      <tr key={cat.id}>
                        <td>
                          <strong>{cat.name}</strong>
                        </td>
                        <td className="rp-mono rp-num">{cat.sort_order}</td>
                        <td className="rp-mono rp-num">{count}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {/* MODIFIERS TAB */}
      {activeTab === "modifiers" ? (
        <section className="rp-card" role="tabpanel" aria-label="Modifiers">
          <div className="rp-label-row" style={{ marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
            <h2 className="rp-h2">Modifier Groups ({props.modifierGroups.length})</h2>
            {props.isOwner ? (
              <button
                type="button"
                className="rp-btn rp-btn-primary rp-btn-sm"
                onClick={() => setDialog({ kind: "add-modifier-group" })}
              >
                Add Modifier Group
              </button>
            ) : null}
          </div>

          {props.modifierGroups.length === 0 ? (
            <p className="rp-muted" style={{ margin: 0 }}>
              No modifier groups yet.
            </p>
          ) : (
            <div className="rp-table-wrap">
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Group</th>
                    <th>Selection</th>
                    <th>Options</th>
                    {props.isOwner ? <th className="rp-num">Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {props.modifierGroups.map((group) => {
                    const groupMods = props.modifiers.filter((m) => m.group_id === group.id);
                    return (
                      <tr key={group.id}>
                        <td>
                          <strong>{group.name}</strong>
                        </td>
                        <td className="rp-mono">
                          min {group.min_select} · max {group.max_select}
                        </td>
                        <td>
                          {groupMods.length === 0 ? (
                            <span className="rp-muted">No options yet</span>
                          ) : (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                              {groupMods.map((mod) => (
                                <span
                                  key={mod.id}
                                  className={`rp-badge ${
                                    mod.is_available ? "rp-badge-success" : "rp-badge-error"
                                  }`}
                                >
                                  {mod.name} (+{formatPaise(mod.price_delta_paise)})
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        {props.isOwner ? (
                          <td className="rp-num">
                            <button
                              type="button"
                              className="rp-btn rp-btn-sm"
                              onClick={() =>
                                setDialog({ kind: "manage-modifier-group", groupId: group.id })
                              }
                            >
                              Manage
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {/* COMBOS TAB */}
      {activeTab === "combos" ? (
        <section className="rp-card" role="tabpanel" aria-label="Combos">
          <div className="rp-label-row" style={{ marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
            <h2 className="rp-h2">Combos ({props.combos.length})</h2>
            {props.isOwner ? (
              <button
                type="button"
                className="rp-btn rp-btn-primary rp-btn-sm"
                onClick={() => setDialog({ kind: "add-combo" })}
              >
                Add Combo
              </button>
            ) : null}
          </div>

          {props.combos.length === 0 ? (
            <p className="rp-muted" style={{ margin: 0 }}>
              No combos yet.
            </p>
          ) : (
            <div className="rp-table-wrap">
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Combo</th>
                    <th>Contents</th>
                    <th className="rp-num">Price</th>
                    <th className="rp-num">GST</th>
                    <th>Status</th>
                    {props.isOwner ? <th className="rp-num">Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {props.combos.map((combo) => {
                    const contents = props.comboItems.filter((ci) => ci.combo_id === combo.id);
                    return (
                      <tr key={combo.id}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <VegDot isVeg={combo.is_veg} />
                            <strong>{combo.name}</strong>
                          </div>
                        </td>
                        <td>
                          {contents.length === 0 ? (
                            <span className="rp-muted">No items added</span>
                          ) : (
                            contents
                              .map((ci) => {
                                const itemName = itemById.get(ci.item_id)?.name ?? ci.item_id;
                                const variantName = ci.variant_id
                                  ? variantById.get(ci.variant_id)?.name
                                  : null;
                                return `${ci.quantity} × ${itemName}${
                                  variantName ? ` (${variantName})` : ""
                                }`;
                              })
                              .join(", ")
                          )}
                        </td>
                        <td className="rp-mono rp-num">{formatPaise(combo.price_paise)}</td>
                        <td className="rp-mono rp-num">{formatGstBps(combo.gst_rate_bps)}</td>
                        <td>
                          <span
                            className={`rp-badge ${
                              combo.is_available ? "rp-badge-success" : "rp-badge-error"
                            }`}
                          >
                            {combo.is_available ? "Available" : "86'd"}
                          </span>
                        </td>
                        {props.isOwner ? (
                          <td className="rp-num">
                            <button
                              type="button"
                              className="rp-btn rp-btn-sm"
                              onClick={() =>
                                setDialog({ kind: "manage-combo", comboId: combo.id })
                              }
                            >
                              Manage
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {/* OUTLET OVERRIDES TAB */}
      {activeTab === "overrides" ? (
        <div style={{ display: "grid", gap: 16 }} role="tabpanel" aria-label="Outlet Overrides">
          <section className="rp-card">
            <div className="rp-label-row" style={{ marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
              <h2 className="rp-h2">Item Overrides ({props.itemOverrides.length})</h2>
              <button
                type="button"
                className="rp-btn rp-btn-primary rp-btn-sm"
                onClick={() => setDialog({ kind: "add-item-override" })}
              >
                Add Item Override
              </button>
            </div>
            {props.itemOverrides.length === 0 ? (
              <p className="rp-muted" style={{ margin: 0 }}>
                No item overrides set.
              </p>
            ) : (
              <div className="rp-table-wrap">
                <table className="rp-table">
                  <thead>
                    <tr>
                      <th>Outlet</th>
                      <th>Item</th>
                      <th className="rp-num">Override Price</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {props.itemOverrides.map((ov) => (
                      <tr key={`${ov.outlet_id}-${ov.item_id}`}>
                        <td>
                          <strong>{outletNameById.get(ov.outlet_id) ?? ov.outlet_id}</strong>
                        </td>
                        <td>{itemById.get(ov.item_id)?.name ?? ov.item_id}</td>
                        <td className="rp-mono rp-num">
                          {ov.price_paise !== null ? formatPaise(ov.price_paise) : "Base price"}
                        </td>
                        <td>
                          <span
                            className={`rp-badge ${
                              ov.is_available ? "rp-badge-success" : "rp-badge-error"
                            }`}
                          >
                            {ov.is_available ? "Available" : "86'd"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rp-card">
            <div className="rp-label-row" style={{ marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
              <h2 className="rp-h2">Variant Overrides ({props.variantOverrides.length})</h2>
              <button
                type="button"
                className="rp-btn rp-btn-primary rp-btn-sm"
                onClick={() => setDialog({ kind: "add-variant-override" })}
              >
                Add Variant Override
              </button>
            </div>
            {props.variantOverrides.length === 0 ? (
              <p className="rp-muted" style={{ margin: 0 }}>
                No variant overrides set.
              </p>
            ) : (
              <div className="rp-table-wrap">
                <table className="rp-table">
                  <thead>
                    <tr>
                      <th>Outlet</th>
                      <th>Item</th>
                      <th>Variant</th>
                      <th className="rp-num">Override Price</th>
                    </tr>
                  </thead>
                  <tbody>
                    {props.variantOverrides.map((ov) => {
                      const v = variantById.get(ov.variant_id);
                      const itemName = v ? itemById.get(v.item_id)?.name : null;
                      return (
                        <tr key={`${ov.outlet_id}-${ov.variant_id}`}>
                          <td>
                            <strong>{outletNameById.get(ov.outlet_id) ?? ov.outlet_id}</strong>
                          </td>
                          <td>{itemName ?? "—"}</td>
                          <td>{v?.name ?? ov.variant_id}</td>
                          <td className="rp-mono rp-num">
                            {ov.price_paise !== null
                              ? formatPaise(ov.price_paise)
                              : "Base price"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* DIALOGS */}
      <MenuDialog
        open={dialog?.kind === "add-item"}
        title="Add Menu Item"
        onClose={() => setDialog(null)}
      >
        <CreateItemForm categories={props.categories} />
      </MenuDialog>

      <MenuDialog
        open={Boolean(editingItem)}
        title={editingItem ? `Edit Item: ${editingItem.name}` : "Edit Item"}
        onClose={() => setDialog(null)}
      >
        {editingItem ? (
          <>
            <EditItemForm key={editingItem.id} item={editingItem} />

            <hr className="rp-divider-dashed" style={{ margin: 0 }} />

            <div style={{ display: "grid", gap: 10 }}>
              <h3 className="rp-h2">Variants</h3>
              {props.variants
                .filter((v) => v.item_id === editingItem.id)
                .map((v) => (
                  <EditVariantForm key={v.id} variant={v} />
                ))}
              <CreateVariantForm itemId={editingItem.id} />
            </div>

            <hr className="rp-divider-dashed" style={{ margin: 0 }} />

            <div style={{ display: "grid", gap: 10 }}>
              <h3 className="rp-h2">Modifier Groups</h3>
              {(() => {
                const linkedIds = new Set(
                  props.itemModifierGroups
                    .filter((l) => l.item_id === editingItem.id)
                    .map((l) => l.group_id)
                );
                const linkedList = props.modifierGroups.filter((g) => linkedIds.has(g.id));
                return linkedList.length > 0 ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {linkedList.map((g) => (
                      <span key={g.id} className="rp-badge">
                        {g.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="rp-muted" style={{ margin: 0 }}>
                    No modifier groups linked.
                  </p>
                );
              })()}
              <LinkItemModifierGroupForm
                itemId={editingItem.id}
                groups={props.modifierGroups}
              />
            </div>
          </>
        ) : null}
      </MenuDialog>

      <MenuDialog
        open={dialog?.kind === "add-category"}
        title="Add Category"
        onClose={() => setDialog(null)}
      >
        <CreateCategoryForm />
      </MenuDialog>

      <MenuDialog
        open={dialog?.kind === "add-modifier-group"}
        title="Add Modifier Group"
        onClose={() => setDialog(null)}
      >
        <CreateModifierGroupForm />
      </MenuDialog>

      <MenuDialog
        open={Boolean(managingGroup)}
        title={managingGroup ? `Modifier Group: ${managingGroup.name}` : "Modifier Group"}
        onClose={closeDialog}
      >
        {managingGroup ? (
          (() => {
            const groupMods = props.modifiers.filter(
              (m) => m.group_id === managingGroup.id
            );
            const affectedItemNames = props.itemModifierGroups
              .filter((l) => l.group_id === managingGroup.id)
              .map((l) => itemById.get(l.item_id)?.name)
              .filter((n): n is string => Boolean(n));
            const groupAffectedText =
              affectedItemNames.length > 0
                ? `Affects: ${affectedItemNames.join(", ")}.`
                : "No items linked.";
            const modAffectedText =
              affectedItemNames.length > 0
                ? `Used by: ${affectedItemNames.join(", ")}.`
                : "No items linked.";

            return (
              <>
                <div style={{ display: "grid", gap: 10 }}>
                  <h3 className="rp-h2">Options</h3>
                  {groupMods.length === 0 ? (
                    <p className="rp-muted" style={{ margin: 0 }}>
                      No modifier options yet.
                    </p>
                  ) : (
                    groupMods.map((m) => {
                      const modKey = `mod:${m.id}`;
                      const isModConfirming = confirmTarget === modKey;
                      return (
                        <div key={m.id} style={{ display: "grid", gap: 8 }}>
                          <div className="rp-modifier-row">
                            <EditModifierForm modifier={m} />
                            {props.isOwner ? (
                              <div className="rp-modifier-row-delete">
                                {!isModConfirming ? (
                                  <button
                                    type="button"
                                    className="rp-btn rp-btn-danger rp-btn-sm"
                                    onClick={() => setConfirmTarget(modKey)}
                                  >
                                    Delete
                                  </button>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                          {props.isOwner ? (
                            <ConfirmActionButton
                              isConfirming={isModConfirming}
                              onConfirmOpen={() => setConfirmTarget(modKey)}
                              onConfirmClose={() => setConfirmTarget(null)}
                              serverAction={deleteModifierAction}
                              hiddenFields={{ modifierId: m.id }}
                              idleLabel="Delete"
                              confirmLabel="Confirm Delete"
                              pendingLabel="Deleting..."
                              confirmPrompt={`Delete "${m.name}"? ${modAffectedText}`}
                              confirmClassName="rp-btn rp-btn-primary rp-btn-sm"
                              confirmFormClassName="rp-modifier-confirm"
                              mode="confirm-only"
                            />
                          ) : null}
                        </div>
                      );
                    })
                  )}
                </div>
                <hr className="rp-divider-dashed" style={{ margin: 0 }} />
                <div style={{ display: "grid", gap: 10 }}>
                  <h3 className="rp-h2">Add Option</h3>
                  <CreateModifierForm groupId={managingGroup.id} />
                </div>
                {props.isOwner ? (
                  <>
                    <hr className="rp-divider-dashed" style={{ margin: 0 }} />
                    <div style={{ justifySelf: "start" }}>
                      <ConfirmActionButton
                        isConfirming={confirmTarget === `group:${managingGroup.id}`}
                        onConfirmOpen={() =>
                          setConfirmTarget(`group:${managingGroup.id}`)
                        }
                        onConfirmClose={() => setConfirmTarget(null)}
                        serverAction={deleteModifierGroupAction}
                        hiddenFields={{ groupId: managingGroup.id }}
                        idleLabel="Delete Group"
                        confirmLabel="Confirm Delete Group"
                        pendingLabel="Deleting..."
                        confirmPrompt={`Delete group "${managingGroup.name}" (${groupMods.length} option${groupMods.length === 1 ? "" : "s"})? ${groupAffectedText}`}
                        idleClassName="rp-btn rp-btn-danger rp-btn-sm"
                        confirmClassName="rp-btn rp-btn-primary rp-btn-sm"
                        onSuccess={closeDialog}
                      />
                    </div>
                  </>
                ) : null}
              </>
            );
          })()
        ) : null}
      </MenuDialog>

      <MenuDialog
        open={dialog?.kind === "add-combo"}
        title="Add Combo"
        onClose={closeDialog}
      >
        <CreateComboForm />
      </MenuDialog>

      <MenuDialog
        open={Boolean(managingCombo)}
        title={managingCombo ? `Combo Contents: ${managingCombo.name}` : "Combo Contents"}
        onClose={closeDialog}
      >
        {managingCombo ? (
          <>
            <div style={{ display: "grid", gap: 8 }}>
              <h3 className="rp-h2">Included Items</h3>
              {(() => {
                const contents = props.comboItems.filter(
                  (ci) => ci.combo_id === managingCombo.id
                );
                if (contents.length === 0) {
                  return (
                    <p className="rp-muted" style={{ margin: 0 }}>
                      No items in this combo yet.
                    </p>
                  );
                }
                return (
                  <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
                    {contents.map((ci) => {
                      const itemName = itemById.get(ci.item_id)?.name ?? ci.item_id;
                      const variantName = ci.variant_id
                        ? variantById.get(ci.variant_id)?.name
                        : null;
                      const confirmKey = `combo:${managingCombo.id}:${ci.item_id}`;
                      return (
                        <li
                          key={`${ci.combo_id}-${ci.item_id}-${ci.variant_id ?? "base"}`}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <span>
                            {ci.quantity} × {itemName}
                            {variantName ? ` (${variantName})` : ""}
                          </span>
                          {props.isOwner ? (
                            <ConfirmActionButton
                              isConfirming={confirmTarget === confirmKey}
                              onConfirmOpen={() => setConfirmTarget(confirmKey)}
                              onConfirmClose={() => setConfirmTarget(null)}
                              serverAction={removeComboItemAction}
                              hiddenFields={{
                                comboId: managingCombo.id,
                                itemId: ci.item_id,
                              }}
                              idleLabel="Remove"
                              confirmLabel="Confirm Remove"
                              pendingLabel="Removing..."
                            />
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                );
              })()}
            </div>
            <hr className="rp-divider-dashed" style={{ margin: 0 }} />
            <div style={{ display: "grid", gap: 10 }}>
              <h3 className="rp-h2">Add Item to Combo</h3>
              <AddComboItemForm
                comboId={managingCombo.id}
                items={props.items}
                variants={props.variants}
              />
            </div>
          </>
        ) : null}
      </MenuDialog>

      <MenuDialog
        open={dialog?.kind === "add-item-override"}
        title="Add Outlet Item Override"
        onClose={() => setDialog(null)}
      >
        <ItemOverrideForm outlets={props.outlets} items={props.items} />
      </MenuDialog>

      <MenuDialog
        open={dialog?.kind === "add-variant-override"}
        title="Add Outlet Variant Override"
        onClose={() => setDialog(null)}
      >
        <VariantOverrideForm
          outlets={props.outlets}
          variants={props.variants}
          itemNamesById={itemNamesById}
        />
      </MenuDialog>
    </div>
  );
}
