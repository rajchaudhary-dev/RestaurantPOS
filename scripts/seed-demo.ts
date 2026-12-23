import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const DEMO_TENANT_ID = "00000000-0000-4000-8000-00000000d001";
const DEMO_TENANT_NAME = "Demo Spice Kitchen";
const DEMO_OUTLET_ID = "00000000-0000-4000-8000-00000000d002";

const DEMO_STATIONS = {
  main: "00000000-0000-4000-8000-00000000d010",
  grill: "00000000-0000-4000-8000-00000000d011",
  bar: "00000000-0000-4000-8000-00000000d012",
} as const;

const DEMO_TABLES = [
  { id: "00000000-0000-4000-8000-00000000d020", name: "T1", capacity: 4 },
  { id: "00000000-0000-4000-8000-00000000d021", name: "T2", capacity: 4 },
  { id: "00000000-0000-4000-8000-00000000d022", name: "T3", capacity: 2 },
  { id: "00000000-0000-4000-8000-00000000d023", name: "T4", capacity: 6 },
] as const;

const DEMO_CATEGORIES = {
  starters: "00000000-0000-4000-8000-00000000d030",
  mains: "00000000-0000-4000-8000-00000000d031",
  beverages: "00000000-0000-4000-8000-00000000d032",
} as const;

const DEMO_ITEMS = {
  paneerTikka: "00000000-0000-4000-8000-00000000d040",
  butterChicken: "00000000-0000-4000-8000-00000000d041",
  pizza: "00000000-0000-4000-8000-00000000d042",
  masalaChai: "00000000-0000-4000-8000-00000000d043",
} as const;

const DEMO_VARIANTS = {
  pizzaRegular: "00000000-0000-4000-8000-00000000d050",
  pizzaLarge: "00000000-0000-4000-8000-00000000d051",
} as const;

const DEMO_MOD_GROUP = "00000000-0000-4000-8000-00000000d060";
const DEMO_MODIFIERS = [
  { id: "00000000-0000-4000-8000-00000000d061", name: "Mild", price_delta_paise: 0 },
  { id: "00000000-0000-4000-8000-00000000d062", name: "Medium", price_delta_paise: 0 },
  { id: "00000000-0000-4000-8000-00000000d063", name: "Extra Spicy", price_delta_paise: 1000 },
] as const;

const DEMO_COMBO = "00000000-0000-4000-8000-00000000d070";

const DEMO_STAFF = [
  { email: "manager@demo-spice.local", role: "manager" },
  { email: "cashier@demo-spice.local", role: "cashier" },
  { email: "waiter@demo-spice.local", role: "waiter" },
  { email: "kitchen@demo-spice.local", role: "kitchen" },
] as const;

function loadEnvLocal(): void {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing ${name} in .env.local`);
  }
  return value;
}

async function main() {
  loadEnvLocal();

  const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  const demoPassword = requireEnv("DEMO_SEED_PASSWORD");
  if (demoPassword.length < 8) {
    throw new Error("DEMO_SEED_PASSWORD must be at least 8 characters");
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Safety guard: refuse to run if DEMO_TENANT_ID belongs to a tenant with an unexpected name
  const { data: existingTenant, error: tenantLookupErr } = await admin
    .from("tenants")
    .select("id, name")
    .eq("id", DEMO_TENANT_ID)
    .maybeSingle();
  if (tenantLookupErr) throw tenantLookupErr;
  if (existingTenant && existingTenant.name !== DEMO_TENANT_NAME) {
    throw new Error(
      `Refusing to seed: tenant ${DEMO_TENANT_ID} has unexpected name "${existingTenant.name}"`
    );
  }

  // Upsert demo tenant & outlet
  const { error: tenantErr } = await admin
    .from("tenants")
    .upsert({ id: DEMO_TENANT_ID, name: DEMO_TENANT_NAME }, { onConflict: "id" });
  if (tenantErr) throw tenantErr;

  const { error: outletErr } = await admin
    .from("outlets")
    .upsert(
      { id: DEMO_OUTLET_ID, tenant_id: DEMO_TENANT_ID, name: "Main Outlet" },
      { onConflict: "id" }
    );
  if (outletErr) throw outletErr;

  // Clear demo tenant transactional data (strictly filtered by DEMO_TENANT_ID)
  await admin.from("audit_logs").delete().eq("tenant_id", DEMO_TENANT_ID);
  await admin.from("payments").delete().eq("tenant_id", DEMO_TENANT_ID);
  await admin.from("bills").delete().eq("tenant_id", DEMO_TENANT_ID);
  await admin.from("outlet_bill_counters").delete().eq("outlet_id", DEMO_OUTLET_ID);
  await admin.from("kot_lines").delete().eq("tenant_id", DEMO_TENANT_ID);
  await admin.from("kots").delete().eq("tenant_id", DEMO_TENANT_ID);
  await admin.from("kot_batches").delete().eq("tenant_id", DEMO_TENANT_ID);
  await admin.from("outlet_kot_counters").delete().eq("outlet_id", DEMO_OUTLET_ID);
  await admin.from("order_lines").delete().eq("tenant_id", DEMO_TENANT_ID);
  await admin.from("orders").delete().eq("tenant_id", DEMO_TENANT_ID);

  // Free existing demo tables and upsert table list
  await admin
    .from("floor_tables")
    .update({ status: "available" })
    .eq("tenant_id", DEMO_TENANT_ID);

  for (const tbl of DEMO_TABLES) {
    const { error } = await admin.from("floor_tables").upsert(
      {
        id: tbl.id,
        tenant_id: DEMO_TENANT_ID,
        outlet_id: DEMO_OUTLET_ID,
        name: tbl.name,
        capacity: tbl.capacity,
        status: "available",
      },
      { onConflict: "id" }
    );
    if (error) throw error;
  }

  // Ensure default station exists (outlet trigger may have created one with a random id)
  const { data: existingDefault } = await admin
    .from("kitchen_stations")
    .select("id")
    .eq("outlet_id", DEMO_OUTLET_ID)
    .eq("is_default", true)
    .maybeSingle();

  const defaultStationId = existingDefault?.id ?? DEMO_STATIONS.main;
  if (!existingDefault) {
    const { error } = await admin.from("kitchen_stations").insert({
      id: defaultStationId,
      tenant_id: DEMO_TENANT_ID,
      outlet_id: DEMO_OUTLET_ID,
      name: "Main Kitchen",
      is_default: true,
    });
    if (error) throw error;
  }

  for (const st of [
    { id: DEMO_STATIONS.grill, name: "Grill" },
    { id: DEMO_STATIONS.bar, name: "Bar" },
  ]) {
    const { error } = await admin.from("kitchen_stations").upsert(
      {
        id: st.id,
        tenant_id: DEMO_TENANT_ID,
        outlet_id: DEMO_OUTLET_ID,
        name: st.name,
        is_default: false,
      },
      { onConflict: "id" }
    );
    if (error) throw error;
  }

  // Menu categories
  await admin.from("menu_categories").upsert(
    [
      { id: DEMO_CATEGORIES.starters, tenant_id: DEMO_TENANT_ID, name: "Starters", sort_order: 1 },
      { id: DEMO_CATEGORIES.mains, tenant_id: DEMO_TENANT_ID, name: "Mains", sort_order: 2 },
      { id: DEMO_CATEGORIES.beverages, tenant_id: DEMO_TENANT_ID, name: "Beverages", sort_order: 3 },
    ],
    { onConflict: "id" }
  );

  // Menu items (GST-exclusive integer paise)
  await admin.from("menu_items").upsert(
    [
      {
        id: DEMO_ITEMS.paneerTikka,
        tenant_id: DEMO_TENANT_ID,
        category_id: DEMO_CATEGORIES.starters,
        name: "Paneer Tikka",
        description: "Chargrilled cottage cheese",
        base_price_paise: 24000,
        gst_rate_bps: 500,
        is_veg: true,
        is_available: true,
      },
      {
        id: DEMO_ITEMS.butterChicken,
        tenant_id: DEMO_TENANT_ID,
        category_id: DEMO_CATEGORIES.mains,
        name: "Butter Chicken",
        description: "Creamy tomato gravy",
        base_price_paise: 32000,
        gst_rate_bps: 500,
        is_veg: false,
        is_available: true,
      },
      {
        id: DEMO_ITEMS.pizza,
        tenant_id: DEMO_TENANT_ID,
        category_id: DEMO_CATEGORIES.mains,
        name: "Farmhouse Pizza",
        description: "Wood-fired crust",
        base_price_paise: 25000,
        gst_rate_bps: 500,
        is_veg: true,
        is_available: true,
      },
      {
        id: DEMO_ITEMS.masalaChai,
        tenant_id: DEMO_TENANT_ID,
        category_id: DEMO_CATEGORIES.beverages,
        name: "Masala Chai",
        description: "Spiced Indian tea",
        base_price_paise: 6000,
        gst_rate_bps: 500,
        is_veg: true,
        is_available: true,
      },
    ],
    { onConflict: "id" }
  );

  // Variants for Pizza
  await admin.from("menu_variants").upsert(
    [
      {
        id: DEMO_VARIANTS.pizzaRegular,
        tenant_id: DEMO_TENANT_ID,
        item_id: DEMO_ITEMS.pizza,
        name: "Regular",
        price_paise: 25000,
        sort_order: 1,
      },
      {
        id: DEMO_VARIANTS.pizzaLarge,
        tenant_id: DEMO_TENANT_ID,
        item_id: DEMO_ITEMS.pizza,
        name: "Large",
        price_paise: 39000,
        sort_order: 2,
      },
    ],
    { onConflict: "id" }
  );

  // Modifier group & modifiers
  await admin.from("modifier_groups").upsert(
    {
      id: DEMO_MOD_GROUP,
      tenant_id: DEMO_TENANT_ID,
      name: "Spice Level",
      min_select: 0,
      max_select: 1,
    },
    { onConflict: "id" }
  );

  await admin.from("modifiers").upsert(
    DEMO_MODIFIERS.map((m) => ({
      id: m.id,
      tenant_id: DEMO_TENANT_ID,
      group_id: DEMO_MOD_GROUP,
      name: m.name,
      price_delta_paise: m.price_delta_paise,
      is_available: true,
    })),
    { onConflict: "id" }
  );

  await admin.from("item_modifier_groups").upsert(
    [
      { tenant_id: DEMO_TENANT_ID, item_id: DEMO_ITEMS.paneerTikka, group_id: DEMO_MOD_GROUP },
      { tenant_id: DEMO_TENANT_ID, item_id: DEMO_ITEMS.butterChicken, group_id: DEMO_MOD_GROUP },
    ],
    { onConflict: "item_id,group_id" }
  );

  // Combo
  await admin.from("combos").upsert(
    {
      id: DEMO_COMBO,
      tenant_id: DEMO_TENANT_ID,
      name: "Pizza + Chai Combo",
      price_paise: 28000,
      gst_rate_bps: 500,
      is_veg: true,
      is_available: true,
    },
    { onConflict: "id" }
  );

  await admin.from("combo_items").upsert(
    [
      {
        tenant_id: DEMO_TENANT_ID,
        combo_id: DEMO_COMBO,
        item_id: DEMO_ITEMS.pizza,
        variant_id: DEMO_VARIANTS.pizzaRegular,
        quantity: 1,
      },
      {
        tenant_id: DEMO_TENANT_ID,
        combo_id: DEMO_COMBO,
        item_id: DEMO_ITEMS.masalaChai,
        variant_id: null,
        quantity: 1,
      },
    ],
    { onConflict: "combo_id,item_id" }
  );

  // Item station assignments
  await admin.from("item_station_assignments").upsert(
    [
      {
        tenant_id: DEMO_TENANT_ID,
        outlet_id: DEMO_OUTLET_ID,
        item_id: DEMO_ITEMS.paneerTikka,
        station_id: DEMO_STATIONS.grill,
      },
      {
        tenant_id: DEMO_TENANT_ID,
        outlet_id: DEMO_OUTLET_ID,
        item_id: DEMO_ITEMS.masalaChai,
        station_id: DEMO_STATIONS.bar,
      },
    ],
    { onConflict: "outlet_id,item_id" }
  );

  // Upsert demo staff users and reset passwords from DEMO_SEED_PASSWORD
  const { data: userList, error: listErr } = await admin.auth.admin.listUsers({
    perPage: 1000,
  });
  if (listErr) throw listErr;

  for (const staff of DEMO_STAFF) {
    const existing = userList.users.find((u) => u.email === staff.email);
    let userId: string;

    if (existing) {
      const { error: updErr } = await admin.auth.admin.updateUserById(existing.id, {
        password: demoPassword,
        email_confirm: true,
      });
      if (updErr) throw updErr;
      userId = existing.id;
    } else {
      const { data: created, error: crtErr } = await admin.auth.admin.createUser({
        email: staff.email,
        password: demoPassword,
        email_confirm: true,
      });
      if (crtErr || !created.user) throw crtErr ?? new Error(`Failed to create ${staff.email}`);
      userId = created.user.id;
    }

    const { error: memErr } = await admin.from("tenant_members").upsert(
      {
        tenant_id: DEMO_TENANT_ID,
        user_id: userId,
        role: staff.role,
        outlet_id: DEMO_OUTLET_ID,
      },
      { onConflict: "user_id" }
    );
    if (memErr) throw memErr;
  }

  console.log(`Seeded "${DEMO_TENANT_NAME}" (${DEMO_TENANT_ID}) successfully.`);
  console.log("Demo staff logins (password from DEMO_SEED_PASSWORD in .env.local):");
  for (const staff of DEMO_STAFF) {
    console.log(`  - ${staff.role}: ${staff.email}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
