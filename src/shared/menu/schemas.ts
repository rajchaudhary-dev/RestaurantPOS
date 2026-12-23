import { z } from "zod";

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, "Category name is required").max(80),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

export const createItemSchema = z.object({
  categoryId: z.string().uuid("Valid category is required"),
  name: z.string().trim().min(1, "Item name is required").max(120),
  description: z.string().trim().max(300).default(""),
  basePricePaise: z.coerce.number().int().min(0),
  gstRateBps: z.coerce.number().int().min(0).max(10000),
  isVeg: z.boolean(),
});

export const updateItemSchema = z.object({
  itemId: z.string().uuid("Valid item is required"),
  name: z.string().trim().min(1, "Item name is required").max(120),
  basePricePaise: z.coerce.number().int().min(0),
  isAvailable: z.boolean(),
});

export const createVariantSchema = z.object({
  itemId: z.string().uuid("Valid item is required"),
  name: z.string().trim().min(1, "Variant name is required").max(80),
  pricePaise: z.coerce.number().int().min(0),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

export const updateVariantSchema = z.object({
  variantId: z.string().uuid("Valid variant is required"),
  pricePaise: z.coerce.number().int().min(0),
});

export const createModifierGroupSchema = z
  .object({
    name: z.string().trim().min(1, "Group name is required").max(80),
    minSelect: z.coerce.number().int().min(0),
    maxSelect: z.coerce.number().int().min(1),
  })
  .refine((val) => val.maxSelect >= val.minSelect, {
    message: "Max selection must be >= min selection",
    path: ["maxSelect"],
  });

export const createModifierSchema = z.object({
  groupId: z.string().uuid("Valid modifier group is required"),
  name: z.string().trim().min(1, "Modifier name is required").max(80),
  priceDeltaPaise: z.coerce.number().int().min(0).default(0),
});

export const updateModifierSchema = z.object({
  modifierId: z.string().uuid("Valid modifier is required"),
  name: z.string().trim().min(1, "Modifier name is required").max(80),
  priceDeltaPaise: z.coerce.number().int().min(0),
  isAvailable: z.boolean(),
});

export const linkItemModifierGroupSchema = z.object({
  itemId: z.string().uuid(),
  groupId: z.string().uuid(),
});

export const createComboSchema = z.object({
  name: z.string().trim().min(1, "Combo name is required").max(120),
  pricePaise: z.coerce.number().int().min(0),
  gstRateBps: z.coerce.number().int().min(0).max(10000),
  isVeg: z.boolean(),
});

export const addComboItemSchema = z.object({
  comboId: z.string().uuid(),
  itemId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  quantity: z.coerce.number().int().min(1).default(1),
});

export const itemOverrideSchema = z.object({
  outletId: z.string().uuid(),
  itemId: z.string().uuid(),
  pricePaise: z
    .union([z.literal(""), z.coerce.number().int().min(0)])
    .transform((v) => (v === "" ? null : v)),
  isAvailable: z.boolean(),
});

export const variantOverrideSchema = z.object({
  outletId: z.string().uuid(),
  variantId: z.string().uuid(),
  pricePaise: z
    .union([z.literal(""), z.coerce.number().int().min(0)])
    .transform((v) => (v === "" ? null : v)),
});

export function formatPaise(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

export function formatGstBps(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;
}
