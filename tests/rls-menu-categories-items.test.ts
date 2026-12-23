import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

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

loadEnvLocal();

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} in .env.local`);
  return value;
}

describe("RLS menu categories, items, and outlet_item_overrides", () => {
  let adminClient: SupabaseClient;
  let anonClient: SupabaseClient;
  let ownerAClient: SupabaseClient;
  let managerA1Client: SupabaseClient;
  let cashierA1Client: SupabaseClient;
  let ownerBClient: SupabaseClient;

  const userIds: string[] = [];
  const tenantAId = crypto.randomUUID();
  const tenantBId = crypto.randomUUID();
  const outletA1Id = crypto.randomUUID();
  const outletA2Id = crypto.randomUUID();
  const outletB1Id = crypto.randomUUID();
  const catAId = crypto.randomUUID();
  const catBId = crypto.randomUUID();
  const itemAId = crypto.randomUUID();
  const itemBId = crypto.randomUUID();

  beforeAll(async () => {
    const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
    const anonKey = requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
    const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");

    adminClient = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    anonClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = Date.now();
    const password = `TestPass!${suffix}`;

    const createUser = async (tag: string) => {
      const email = `menu1-${tag}-${suffix}@example.com`;
      const res = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (res.error || !res.data.user) {
        throw res.error ?? new Error(`Failed to create ${tag}`);
      }
      userIds.push(res.data.user.id);
      const client = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const signIn = await client.auth.signInWithPassword({ email, password });
      if (signIn.error) throw signIn.error;
      return { id: res.data.user.id, client };
    };

    const [uOwnerA, uManagerA1, uCashierA1, uOwnerB] = await Promise.all([
      createUser("owner-a"),
      createUser("mgr-a1"),
      createUser("cash-a1"),
      createUser("owner-b"),
    ]);
    ownerAClient = uOwnerA.client;
    managerA1Client = uManagerA1.client;
    cashierA1Client = uCashierA1.client;
    ownerBClient = uOwnerB.client;

    await adminClient.from("tenants").insert([
      { id: tenantAId, name: "Menu Tenant A" },
      { id: tenantBId, name: "Menu Tenant B" },
    ]);
    await adminClient.from("outlets").insert([
      { id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" },
      { id: outletA2Id, tenant_id: tenantAId, name: "Outlet A2" },
      { id: outletB1Id, tenant_id: tenantBId, name: "Outlet B1" },
    ]);
    await adminClient.from("tenant_members").insert([
      { tenant_id: tenantAId, user_id: uOwnerA.id, role: "owner", outlet_id: null },
      { tenant_id: tenantAId, user_id: uManagerA1.id, role: "manager", outlet_id: outletA1Id },
      { tenant_id: tenantAId, user_id: uCashierA1.id, role: "cashier", outlet_id: outletA1Id },
      { tenant_id: tenantBId, user_id: uOwnerB.id, role: "owner", outlet_id: null },
    ]);
    await adminClient.from("menu_categories").insert([
      { id: catAId, tenant_id: tenantAId, name: "Mains", sort_order: 1 },
      { id: catBId, tenant_id: tenantBId, name: "Mains B", sort_order: 1 },
    ]);
    await adminClient.from("menu_items").insert([
      {
        id: itemAId,
        tenant_id: tenantAId,
        category_id: catAId,
        name: "Paneer Tikka",
        base_price_paise: 25000,
        gst_rate_bps: 500,
        is_veg: true,
        is_available: true,
      },
      {
        id: itemBId,
        tenant_id: tenantBId,
        category_id: catBId,
        name: "Burger B",
        base_price_paise: 15000,
        gst_rate_bps: 500,
        is_veg: false,
        is_available: true,
      },
    ]);
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient
      .from("outlet_item_overrides")
      .delete()
      .in("tenant_id", [tenantAId, tenantBId]);
    await adminClient
      .from("menu_items")
      .delete()
      .in("tenant_id", [tenantAId, tenantBId]);
    await adminClient
      .from("menu_categories")
      .delete()
      .in("tenant_id", [tenantAId, tenantBId]);
    await adminClient
      .from("tenant_members")
      .delete()
      .in("tenant_id", [tenantAId, tenantBId]);
    await adminClient
      .from("outlets")
      .delete()
      .in("tenant_id", [tenantAId, tenantBId]);
    await adminClient
      .from("tenants")
      .delete()
      .in("id", [tenantAId, tenantBId]);
    await Promise.all(userIds.map((id) => adminClient.auth.admin.deleteUser(id)));
  });

  it("denies anon access to menu_categories, menu_items, and outlet_item_overrides", async () => {
    const [cats, items, overrides] = await Promise.all([
      anonClient.from("menu_categories").select("id"),
      anonClient.from("menu_items").select("id"),
      anonClient.from("outlet_item_overrides").select("item_id"),
    ]);
    expect(cats.data ?? []).toEqual([]);
    expect(items.data ?? []).toEqual([]);
    expect(overrides.data ?? []).toEqual([]);
  });

  it("denies cross-tenant reads and composite FK cross-tenant links", async () => {
    const { data: crossRead } = await ownerAClient
      .from("menu_items")
      .select("id")
      .eq("id", itemBId);
    expect(crossRead).toEqual([]);

    // Even adminClient cannot link a Tenant A item to a Tenant B category (composite FK)
    const { error: fkErr } = await adminClient.from("menu_items").insert({
      tenant_id: tenantAId,
      category_id: catBId,
      name: "Cross-tenant FK",
      base_price_paise: 10000,
      gst_rate_bps: 500,
      is_veg: true,
    });
    expect(fkErr).not.toBeNull();
  });

  it("allows owner to manage shared menu and any outlet override, but not another tenant", async () => {
    const { error: insertItemErr } = await ownerAClient
      .from("menu_items")
      .insert({
        tenant_id: tenantAId,
        category_id: catAId,
        name: "Dal Makhani",
        base_price_paise: 22000,
        gst_rate_bps: 500,
        is_veg: true,
      });
    expect(insertItemErr).toBeNull();

    const { error: overrideErr } = await ownerAClient
      .from("outlet_item_overrides")
      .upsert({
        tenant_id: tenantAId,
        outlet_id: outletA2Id,
        item_id: itemAId,
        price_paise: 27000,
        is_available: false,
      });
    expect(overrideErr).toBeNull();

    const { error: crossInsertErr } = await ownerBClient
      .from("menu_categories")
      .insert({ tenant_id: tenantAId, name: "Hacked", sort_order: 9 });
    expect(crossInsertErr).not.toBeNull();
  });

  it("allows manager to edit only their own outlet overrides and denies shared menu writes", async () => {
    // Manager can read shared menu
    const { data: items } = await managerA1Client.from("menu_items").select("id");
    expect((items?.length ?? 0) >= 1).toBe(true);

    // Manager CANNOT edit shared menu
    const { error: sharedInsertErr } = await managerA1Client
      .from("menu_items")
      .insert({
        tenant_id: tenantAId,
        category_id: catAId,
        name: "Unauthorized Item",
        base_price_paise: 10000,
        gst_rate_bps: 500,
        is_veg: true,
      });
    expect(sharedInsertErr).not.toBeNull();

    // Manager CAN edit their own outlet A1 override
    const { error: ownOverrideErr } = await managerA1Client
      .from("outlet_item_overrides")
      .upsert({
        tenant_id: tenantAId,
        outlet_id: outletA1Id,
        item_id: itemAId,
        price_paise: 26000,
        is_available: true,
      });
    expect(ownOverrideErr).toBeNull();

    // Manager CANNOT edit outlet A2 override
    const { error: otherOutletErr } = await managerA1Client
      .from("outlet_item_overrides")
      .upsert({
        tenant_id: tenantAId,
        outlet_id: outletA2Id,
        item_id: itemAId,
        price_paise: 100,
        is_available: false,
      });
    expect(otherOutletErr).not.toBeNull();
  });

  it("keeps cashier read-only on shared menu and outlet overrides", async () => {
    const { data: items } = await cashierA1Client.from("menu_items").select("id");
    expect((items?.length ?? 0) >= 1).toBe(true);

    const { error: insertCatErr } = await cashierA1Client
      .from("menu_categories")
      .insert({ tenant_id: tenantAId, name: "Cashier Cat", sort_order: 2 });
    expect(insertCatErr).not.toBeNull();

    const { error: overrideErr } = await cashierA1Client
      .from("outlet_item_overrides")
      .upsert({
        tenant_id: tenantAId,
        outlet_id: outletA1Id,
        item_id: itemAId,
        price_paise: 100,
        is_available: false,
      });
    expect(overrideErr).not.toBeNull();
  });
});
