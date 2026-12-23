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

describe("RLS combos and combo_items", () => {
  let adminClient: SupabaseClient;
  let anonClient: SupabaseClient;
  let ownerAClient: SupabaseClient;
  let managerA1Client: SupabaseClient;

  const userIds: string[] = [];
  const tenantAId = crypto.randomUUID();
  const outletA1Id = crypto.randomUUID();
  const catAId = crypto.randomUUID();
  const item1Id = crypto.randomUUID();
  const item2Id = crypto.randomUUID();
  const variant1Id = crypto.randomUUID();
  const comboAId = crypto.randomUUID();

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
      const email = `menu4-${tag}-${suffix}@example.com`;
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

    const [uOwnerA, uManagerA1] = await Promise.all([
      createUser("owner-a"),
      createUser("mgr-a1"),
    ]);
    ownerAClient = uOwnerA.client;
    managerA1Client = uManagerA1.client;

    await adminClient.from("tenants").insert({ id: tenantAId, name: "Combo Tenant A" });
    await adminClient.from("outlets").insert({ id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" });
    await adminClient.from("tenant_members").insert([
      { tenant_id: tenantAId, user_id: uOwnerA.id, role: "owner", outlet_id: null },
      { tenant_id: tenantAId, user_id: uManagerA1.id, role: "manager", outlet_id: outletA1Id },
    ]);
    await adminClient.from("menu_categories").insert({
      id: catAId,
      tenant_id: tenantAId,
      name: "Meals",
      sort_order: 1,
    });
    await adminClient.from("menu_items").insert([
      {
        id: item1Id,
        tenant_id: tenantAId,
        category_id: catAId,
        name: "Pizza",
        base_price_paise: 25000,
        gst_rate_bps: 500,
        is_veg: true,
      },
      {
        id: item2Id,
        tenant_id: tenantAId,
        category_id: catAId,
        name: "Coke",
        base_price_paise: 6000,
        gst_rate_bps: 1800,
        is_veg: true,
      },
    ]);
    await adminClient.from("menu_variants").insert({
      id: variant1Id,
      tenant_id: tenantAId,
      item_id: item1Id,
      name: "Medium",
      price_paise: 29900,
      sort_order: 1,
    });
    await adminClient.from("combos").insert({
      id: comboAId,
      tenant_id: tenantAId,
      name: "Pizza + Coke Combo",
      price_paise: 32000,
      gst_rate_bps: 500,
      is_veg: true,
      is_available: true,
    });
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient.from("combo_items").delete().eq("tenant_id", tenantAId);
    await adminClient.from("combos").delete().eq("tenant_id", tenantAId);
    await adminClient.from("menu_variants").delete().eq("tenant_id", tenantAId);
    await adminClient.from("menu_items").delete().eq("tenant_id", tenantAId);
    await adminClient.from("menu_categories").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenant_members").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlets").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenants").delete().eq("id", tenantAId);
    await Promise.all(userIds.map((id) => adminClient.auth.admin.deleteUser(id)));
  });

  it("denies anon access and rejects mismatched (variant_id, item_id) via composite FK", async () => {
    const { data: anonCombos } = await anonClient.from("combos").select("id");
    expect(anonCombos ?? []).toEqual([]);

    // variant1Id belongs to item1Id, NOT item2Id
    const { error: mismatchErr } = await adminClient.from("combo_items").insert({
      tenant_id: tenantAId,
      combo_id: comboAId,
      item_id: item2Id,
      variant_id: variant1Id,
      quantity: 1,
    });
    expect(mismatchErr).not.toBeNull();
  });

  it("allows owner to manage combo items and keeps manager read-only", async () => {
    const { error: insertItem1 } = await ownerAClient.from("combo_items").insert({
      tenant_id: tenantAId,
      combo_id: comboAId,
      item_id: item1Id,
      variant_id: variant1Id,
      quantity: 1,
    });
    expect(insertItem1).toBeNull();

    const { error: insertItem2 } = await ownerAClient.from("combo_items").insert({
      tenant_id: tenantAId,
      combo_id: comboAId,
      item_id: item2Id,
      variant_id: null,
      quantity: 1,
    });
    expect(insertItem2).toBeNull();

    const { data: mgrCombos } = await managerA1Client.from("combos").select("id");
    expect((mgrCombos?.length ?? 0) >= 1).toBe(true);

    const { error: mgrWriteErr } = await managerA1Client.from("combos").insert({
      tenant_id: tenantAId,
      name: "Unauthorized Combo",
      price_paise: 10000,
      gst_rate_bps: 500,
      is_veg: true,
    });
    expect(mgrWriteErr).not.toBeNull();
  });
});
