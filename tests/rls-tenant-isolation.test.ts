import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

function loadEnvLocal(): void {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return;

  const lines = readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing ${name}. Add your hosted Supabase dev project keys to .env.local to run RLS tests.`
    );
  }
  return value;
}

describe("RLS tenant, outlet, and role isolation", () => {
  let adminClient: SupabaseClient;
  let anonClient: SupabaseClient;
  let ownerAClient: SupabaseClient;
  let staffA1Client: SupabaseClient;
  let ownerBClient: SupabaseClient;

  let ownerAId = "";
  let staffA1Id = "";
  let ownerBId = "";
  let extraUserId = "";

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
      const email = `rls-${tag}-${suffix}@example.com`;
      const res = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (res.error || !res.data.user) {
        throw res.error ?? new Error(`Failed to create ${tag}`);
      }
      const client = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const signIn = await client.auth.signInWithPassword({ email, password });
      if (signIn.error) throw signIn.error;
      return { id: res.data.user.id, client };
    };

    const [uOwnerA, uStaffA1, uOwnerB, uExtra] = await Promise.all([
      createUser("owner-a"),
      createUser("staff-a1"),
      createUser("owner-b"),
      createUser("extra"),
    ]);
    ownerAId = uOwnerA.id;
    ownerAClient = uOwnerA.client;
    staffA1Id = uStaffA1.id;
    staffA1Client = uStaffA1.client;
    ownerBId = uOwnerB.id;
    ownerBClient = uOwnerB.client;
    extraUserId = uExtra.id;

    await adminClient.from("tenants").insert([
      { id: tenantAId, name: "Tenant A" },
      { id: tenantBId, name: "Tenant B" },
    ]);
    await adminClient.from("outlets").insert([
      { id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" },
      { id: outletA2Id, tenant_id: tenantAId, name: "Outlet A2" },
      { id: outletB1Id, tenant_id: tenantBId, name: "Outlet B1" },
    ]);
    await adminClient.from("tenant_members").insert([
      { tenant_id: tenantAId, user_id: ownerAId, role: "owner", outlet_id: null },
      { tenant_id: tenantAId, user_id: staffA1Id, role: "cashier", outlet_id: outletA1Id },
      { tenant_id: tenantBId, user_id: ownerBId, role: "owner", outlet_id: null },
    ]);
    await adminClient.from("menu_categories").insert([
      { id: catAId, tenant_id: tenantAId, name: "Cat A", sort_order: 1 },
      { id: catBId, tenant_id: tenantBId, name: "Cat B", sort_order: 1 },
    ]);
    await adminClient.from("menu_items").insert([
      {
        id: itemAId,
        tenant_id: tenantAId,
        category_id: catAId,
        name: "Item A",
        base_price_paise: 10000,
        gst_rate_bps: 500,
        is_veg: true,
      },
      {
        id: itemBId,
        tenant_id: tenantBId,
        category_id: catBId,
        name: "Item B",
        base_price_paise: 12000,
        gst_rate_bps: 500,
        is_veg: true,
      },
    ]);
    await adminClient.from("outlet_item_overrides").insert([
      { tenant_id: tenantAId, outlet_id: outletA1Id, item_id: itemAId, price_paise: 11000, is_available: true },
      { tenant_id: tenantAId, outlet_id: outletA2Id, item_id: itemAId, price_paise: 12000, is_available: false },
      { tenant_id: tenantBId, outlet_id: outletB1Id, item_id: itemBId, price_paise: 13000, is_available: true },
    ]);
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient.from("outlet_item_overrides").delete().in("tenant_id", [tenantAId, tenantBId]);
    await adminClient.from("menu_items").delete().in("tenant_id", [tenantAId, tenantBId]);
    await adminClient.from("menu_categories").delete().in("tenant_id", [tenantAId, tenantBId]);
    await adminClient.from("tenant_members").delete().in("tenant_id", [tenantAId, tenantBId]);
    await adminClient.from("outlets").delete().in("tenant_id", [tenantAId, tenantBId]);
    await adminClient.from("tenants").delete().in("id", [tenantAId, tenantBId]);
    if (ownerAId) await adminClient.auth.admin.deleteUser(ownerAId);
    if (staffA1Id) await adminClient.auth.admin.deleteUser(staffA1Id);
    if (ownerBId) await adminClient.auth.admin.deleteUser(ownerBId);
    if (extraUserId) await adminClient.auth.admin.deleteUser(extraUserId);
  });

  it("allows owner to see all outlets and overrides in their tenant, but not another tenant's", async () => {
    const { data: outlets, error: outletsErr } = await ownerAClient
      .from("outlets")
      .select("id")
      .order("name");
    expect(outletsErr).toBeNull();
    expect(outlets?.map((o) => o.id).sort()).toEqual([outletA1Id, outletA2Id].sort());

    const { data: overrides } = await ownerAClient
      .from("outlet_item_overrides")
      .select("outlet_id");
    expect(overrides?.map((o) => o.outlet_id).sort()).toEqual(
      [outletA1Id, outletA2Id].sort()
    );
  });

  it("denies cross-tenant read, update, insert, and delete on menu_items", async () => {
    const readRes = await ownerAClient.from("menu_items").select("id").eq("id", itemBId);
    expect(readRes.error).toBeNull();
    expect(readRes.data).toEqual([]);

    const updateRes = await ownerAClient
      .from("menu_items")
      .update({ name: "Hacked" })
      .eq("id", itemBId)
      .select();
    expect(updateRes.error).toBeNull();
    expect(updateRes.data).toEqual([]);

    const insertRes = await ownerAClient.from("menu_items").insert({
      tenant_id: tenantBId,
      category_id: catBId,
      name: "Cross-tenant insert",
      base_price_paise: 1000,
      gst_rate_bps: 500,
      is_veg: true,
    });
    expect(insertRes.error).not.toBeNull();

    const deleteRes = await ownerAClient
      .from("menu_items")
      .delete()
      .eq("id", itemBId)
      .select();
    expect(deleteRes.error).toBeNull();
    expect(deleteRes.data).toEqual([]);

    const verifyB = await ownerBClient
      .from("menu_items")
      .select("name")
      .eq("id", itemBId)
      .single();
    expect(verifyB.data?.name).toBe("Item B");
  });

  it("scopes staff to their assigned outlet and denies cross-outlet access", async () => {
    const { data: outlets, error: outletsErr } = await staffA1Client
      .from("outlets")
      .select("id");
    expect(outletsErr).toBeNull();
    expect(outlets?.map((o) => o.id)).toEqual([outletA1Id]);

    const { data: visibleOverrides } = await staffA1Client
      .from("outlet_item_overrides")
      .select("outlet_id");
    expect(visibleOverrides?.map((o) => o.outlet_id)).toEqual([outletA1Id]);
  });

  it("prevents users from changing their own role or escalating privileges", async () => {
    const { data: selfEscalateData, error: selfEscalateErr } = await staffA1Client
      .from("tenant_members")
      .update({ role: "owner" })
      .eq("user_id", staffA1Id)
      .select();
    expect(selfEscalateErr !== null || (selfEscalateData?.length ?? 0) === 0).toBe(true);

    const { error: staffInsertErr } = await staffA1Client
      .from("tenant_members")
      .insert({
        tenant_id: tenantAId,
        user_id: crypto.randomUUID(),
        role: "cashier",
        outlet_id: outletA1Id,
      });
    expect(staffInsertErr).not.toBeNull();

    const { data: ownerSelfUpdate, error: ownerSelfUpdateErr } = await ownerAClient
      .from("tenant_members")
      .update({ role: "manager" })
      .eq("user_id", ownerAId)
      .select();
    expect(ownerSelfUpdateErr !== null || (ownerSelfUpdate?.length ?? 0) === 0).toBe(true);

    const { data: ownerSelfDelete, error: ownerSelfDeleteErr } = await ownerAClient
      .from("tenant_members")
      .delete()
      .eq("user_id", ownerAId)
      .select();
    expect(ownerSelfDeleteErr !== null || (ownerSelfDelete?.length ?? 0) === 0).toBe(true);

    const { data: promoteOwnerData, error: promoteOwnerErr } = await ownerAClient
      .from("tenant_members")
      .update({ role: "owner", outlet_id: null })
      .eq("user_id", staffA1Id)
      .select();
    expect(promoteOwnerErr !== null || (promoteOwnerData?.length ?? 0) === 0).toBe(true);
  });

  it("rejects owner's direct insert or update on tenant_members with another user's id", async () => {
    const { error: directInsertErr } = await ownerAClient
      .from("tenant_members")
      .insert({
        tenant_id: tenantAId,
        user_id: extraUserId,
        role: "waiter",
        outlet_id: outletA1Id,
      });
    expect(directInsertErr).not.toBeNull();

    const { data: directUpdateData, error: directUpdateErr } = await ownerAClient
      .from("tenant_members")
      .update({ role: "manager" })
      .eq("user_id", staffA1Id)
      .select();
    expect(directUpdateErr !== null || (directUpdateData?.length ?? 0) === 0).toBe(true);
  });

  it("rejects onboarding RPC for anon and existing members", async () => {
    const anonRpc = await anonClient.rpc("create_restaurant_and_outlet", {
      restaurant_name: "Anon Rest",
      outlet_name: "Main",
    });
    expect(anonRpc.error).not.toBeNull();

    const existingMemberRpc = await ownerAClient.rpc(
      "create_restaurant_and_outlet",
      {
        restaurant_name: "Second Rest",
        outlet_name: "Main",
      }
    );
    expect(existingMemberRpc.error).not.toBeNull();
  });
});
