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

describe("RLS modifier_groups, modifiers, and item_modifier_groups", () => {
  let adminClient: SupabaseClient;
  let anonClient: SupabaseClient;
  let ownerAClient: SupabaseClient;
  let managerA1Client: SupabaseClient;

  const userIds: string[] = [];
  const tenantAId = crypto.randomUUID();
  const tenantBId = crypto.randomUUID();
  const outletA1Id = crypto.randomUUID();
  const catAId = crypto.randomUUID();
  const itemAId = crypto.randomUUID();
  const groupAId = crypto.randomUUID();
  const groupBId = crypto.randomUUID();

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
      const email = `menu3-${tag}-${suffix}@example.com`;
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

    await adminClient.from("tenants").insert([
      { id: tenantAId, name: "Mod Tenant A" },
      { id: tenantBId, name: "Mod Tenant B" },
    ]);
    await adminClient.from("outlets").insert([
      { id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" },
    ]);
    await adminClient.from("tenant_members").insert([
      { tenant_id: tenantAId, user_id: uOwnerA.id, role: "owner", outlet_id: null },
      { tenant_id: tenantAId, user_id: uManagerA1.id, role: "manager", outlet_id: outletA1Id },
    ]);
    await adminClient.from("menu_categories").insert([
      { id: catAId, tenant_id: tenantAId, name: "Pizza", sort_order: 1 },
    ]);
    await adminClient.from("menu_items").insert([
      {
        id: itemAId,
        tenant_id: tenantAId,
        category_id: catAId,
        name: "Farmhouse",
        base_price_paise: 30000,
        gst_rate_bps: 500,
        is_veg: true,
      },
    ]);
    await adminClient.from("modifier_groups").insert([
      { id: groupAId, tenant_id: tenantAId, name: "Toppings", min_select: 0, max_select: 2 },
      { id: groupBId, tenant_id: tenantBId, name: "Toppings B", min_select: 0, max_select: 2 },
    ]);
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient
      .from("order_lines")
      .delete()
      .in("tenant_id", [tenantAId, tenantBId]);
    await adminClient
      .from("orders")
      .delete()
      .in("tenant_id", [tenantAId, tenantBId]);
    await adminClient
      .from("item_modifier_groups")
      .delete()
      .in("tenant_id", [tenantAId, tenantBId]);
    await adminClient
      .from("modifiers")
      .delete()
      .in("tenant_id", [tenantAId, tenantBId]);
    await adminClient
      .from("modifier_groups")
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

  it("denies anon access and enforces max_select >= 1 and composite FKs", async () => {
    const { data: anonGroups } = await anonClient
      .from("modifier_groups")
      .select("id");
    expect(anonGroups ?? []).toEqual([]);

    const { error: maxZeroErr } = await adminClient
      .from("modifier_groups")
      .insert({
        tenant_id: tenantAId,
        name: "Invalid max",
        min_select: 0,
        max_select: 0,
      });
    expect(maxZeroErr).not.toBeNull();

    const { error: crossLinkErr } = await adminClient
      .from("item_modifier_groups")
      .insert({
        tenant_id: tenantAId,
        item_id: itemAId,
        group_id: groupBId,
      });
    expect(crossLinkErr).not.toBeNull();
  });

  it("allows owner to manage modifiers and links, while manager is read-only", async () => {
    const { error: modErr } = await ownerAClient.from("modifiers").insert({
      tenant_id: tenantAId,
      group_id: groupAId,
      name: "Extra Cheese",
      price_delta_paise: 5000,
      is_available: true,
    });
    expect(modErr).toBeNull();

    const { error: linkErr } = await ownerAClient
      .from("item_modifier_groups")
      .insert({
        tenant_id: tenantAId,
        item_id: itemAId,
        group_id: groupAId,
      });
    expect(linkErr).toBeNull();

    const { data: mgrMods } = await managerA1Client
      .from("modifiers")
      .select("id");
    expect((mgrMods?.length ?? 0) >= 1).toBe(true);

    const { error: mgrWriteErr } = await managerA1Client
      .from("modifiers")
      .insert({
        tenant_id: tenantAId,
        group_id: groupAId,
        name: "Unauthorized",
        price_delta_paise: 1000,
      });
    expect(mgrWriteErr).not.toBeNull();
  });

  it("preserves old order line modifiers_snapshot and unit_price_paise after deleting modifier and group", async () => {
    const {
      data: { user: ownerUser },
    } = await ownerAClient.auth.getUser();
    const { data: orderData, error: ordErr } = await adminClient.rpc("create_order", {
      p_actor_id: ownerUser!.id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_table_id: null,
      p_idempotency_key: `mod-del-${Date.now()}`,
      p_request_hash: "mod-del-hash",
      p_notes: "",
      p_lines: [
        {
          item_id: itemAId,
          variant_id: null,
          combo_id: null,
          name_snapshot: "Farmhouse",
          variant_name_snapshot: null,
          modifiers_snapshot: [
            { id: crypto.randomUUID(), name: "Extra Cheese", price_delta_paise: 5000 },
          ],
          combo_components_snapshot: [],
          unit_price_paise: 35000,
          quantity: 1,
          gst_rate_bps: 500,
          notes: "",
        },
      ],
    });
    expect(ordErr).toBeNull();
    const orderId = (orderData as { id: string }).id;

    // Owner deletes the modifier group (cascading modifiers and item_modifier_groups)
    const { error: delErr } = await ownerAClient
      .from("modifier_groups")
      .delete()
      .eq("id", groupAId)
      .eq("tenant_id", tenantAId);
    expect(delErr).toBeNull();

    // Old order line keeps its modifiers_snapshot and unit_price_paise
    const { data: line } = await adminClient
      .from("order_lines")
      .select("unit_price_paise, modifiers_snapshot")
      .eq("order_id", orderId)
      .single();
    expect(line?.unit_price_paise).toBe(35000);
    expect(line?.modifiers_snapshot).toEqual([
      expect.objectContaining({ name: "Extra Cheese", price_delta_paise: 5000 }),
    ]);
  });
});
