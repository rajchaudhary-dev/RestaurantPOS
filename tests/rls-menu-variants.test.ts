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

describe("RLS menu_variants and outlet_variant_overrides", () => {
  let adminClient: SupabaseClient;
  let anonClient: SupabaseClient;
  let ownerAClient: SupabaseClient;
  let managerA1Client: SupabaseClient;
  let cashierA1Client: SupabaseClient;

  const userIds: string[] = [];
  const tenantAId = crypto.randomUUID();
  const tenantBId = crypto.randomUUID();
  const outletA1Id = crypto.randomUUID();
  const outletA2Id = crypto.randomUUID();
  const catAId = crypto.randomUUID();
  const catBId = crypto.randomUUID();
  const itemAId = crypto.randomUUID();
  const itemBId = crypto.randomUUID();
  const variantAId = crypto.randomUUID();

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
      const email = `menu2-${tag}-${suffix}@example.com`;
      const res = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (res.error || !res.data.user) throw res.error ?? new Error(tag);
      userIds.push(res.data.user.id);
      const client = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const signIn = await client.auth.signInWithPassword({ email, password });
      if (signIn.error) throw signIn.error;
      return { id: res.data.user.id, client };
    };

    const [uOwnerA, uManagerA1, uCashierA1] = await Promise.all([
      createUser("owner-a"),
      createUser("mgr-a1"),
      createUser("cash-a1"),
    ]);
    ownerAClient = uOwnerA.client;
    managerA1Client = uManagerA1.client;
    cashierA1Client = uCashierA1.client;

    await adminClient.from("tenants").insert([
      { id: tenantAId, name: "Var Tenant A" },
      { id: tenantBId, name: "Var Tenant B" },
    ]);
    await adminClient.from("outlets").insert([
      { id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" },
      { id: outletA2Id, tenant_id: tenantAId, name: "Outlet A2" },
    ]);
    await adminClient.from("tenant_members").insert([
      { tenant_id: tenantAId, user_id: uOwnerA.id, role: "owner", outlet_id: null },
      { tenant_id: tenantAId, user_id: uManagerA1.id, role: "manager", outlet_id: outletA1Id },
      { tenant_id: tenantAId, user_id: uCashierA1.id, role: "cashier", outlet_id: outletA1Id },
    ]);
    await adminClient.from("menu_categories").insert([
      { id: catAId, tenant_id: tenantAId, name: "Pizza", sort_order: 1 },
      { id: catBId, tenant_id: tenantBId, name: "Pizza B", sort_order: 1 },
    ]);
    await adminClient.from("menu_items").insert([
      {
        id: itemAId,
        tenant_id: tenantAId,
        category_id: catAId,
        name: "Margherita",
        base_price_paise: 20000,
        gst_rate_bps: 500,
        is_veg: true,
      },
      {
        id: itemBId,
        tenant_id: tenantBId,
        category_id: catBId,
        name: "Pepperoni B",
        base_price_paise: 30000,
        gst_rate_bps: 500,
        is_veg: false,
      },
    ]);
    await adminClient.from("menu_variants").insert({
      id: variantAId,
      tenant_id: tenantAId,
      item_id: itemAId,
      name: "Large",
      price_paise: 39900,
      sort_order: 1,
    });
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient
      .from("outlet_variant_overrides")
      .delete()
      .in("tenant_id", [tenantAId, tenantBId]);
    await adminClient
      .from("menu_variants")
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

  it("denies anon access and cross-tenant composite FK links", async () => {
    const { data: anonVars } = await anonClient
      .from("menu_variants")
      .select("id");
    expect(anonVars ?? []).toEqual([]);

    const { error: fkErr } = await adminClient.from("menu_variants").insert({
      tenant_id: tenantAId,
      item_id: itemBId,
      name: "Cross-tenant",
      price_paise: 10000,
      sort_order: 1,
    });
    expect(fkErr).not.toBeNull();
  });

  it("allows owner to manage variants and any outlet variant override", async () => {
    const { error: varErr } = await ownerAClient.from("menu_variants").insert({
      tenant_id: tenantAId,
      item_id: itemAId,
      name: "Regular",
      price_paise: 24900,
      sort_order: 0,
    });
    expect(varErr).toBeNull();

    const { error: ovErr } = await ownerAClient
      .from("outlet_variant_overrides")
      .upsert({
        tenant_id: tenantAId,
        outlet_id: outletA2Id,
        variant_id: variantAId,
        price_paise: 42900,
      });
    expect(ovErr).toBeNull();
  });

  it("allows manager to edit only own outlet variant overrides and denies variant writes", async () => {
    const { error: varWriteErr } = await managerA1Client
      .from("menu_variants")
      .insert({
        tenant_id: tenantAId,
        item_id: itemAId,
        name: "Unauthorized",
        price_paise: 10000,
        sort_order: 2,
      });
    expect(varWriteErr).not.toBeNull();

    const { error: ownOvErr } = await managerA1Client
      .from("outlet_variant_overrides")
      .upsert({
        tenant_id: tenantAId,
        outlet_id: outletA1Id,
        variant_id: variantAId,
        price_paise: 41000,
      });
    expect(ownOvErr).toBeNull();

    const { error: otherOvErr } = await managerA1Client
      .from("outlet_variant_overrides")
      .upsert({
        tenant_id: tenantAId,
        outlet_id: outletA2Id,
        variant_id: variantAId,
        price_paise: 100,
      });
    expect(otherOvErr).not.toBeNull();
  });

  it("keeps cashier read-only on variants and variant overrides", async () => {
    const { data: vars } = await cashierA1Client
      .from("menu_variants")
      .select("id");
    expect((vars?.length ?? 0) >= 1).toBe(true);

    const { error: ovErr } = await cashierA1Client
      .from("outlet_variant_overrides")
      .upsert({
        tenant_id: tenantAId,
        outlet_id: outletA1Id,
        variant_id: variantAId,
        price_paise: 100,
      });
    expect(ovErr).not.toBeNull();
  });
});
