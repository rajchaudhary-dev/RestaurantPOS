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

describe("RLS & RPC kitchen_stations and item_station_assignments", () => {
  let adminClient: SupabaseClient;
  let ownerAClient: SupabaseClient;
  let kitchenA1Client: SupabaseClient;

  let ownerAId = "";
  let managerA1Id = "";
  let kitchenA1Id = "";
  const userIds: string[] = [];

  const tenantAId = crypto.randomUUID();
  const outletA1Id = crypto.randomUUID();
  const outletA2Id = crypto.randomUUID();
  const catAId = crypto.randomUUID();
  const itemAId = crypto.randomUUID();

  beforeAll(async () => {
    const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
    const anonKey = requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
    const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");

    adminClient = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = Date.now();
    const password = `TestPass!${suffix}`;

    const createUser = async (tag: string) => {
      const email = `ks-${tag}-${suffix}@example.com`;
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

    const [uOwner, uManager, uKitchen] = await Promise.all([
      createUser("owner"),
      createUser("manager"),
      createUser("kitchen"),
    ]);
    ownerAId = uOwner.id;
    ownerAClient = uOwner.client;
    managerA1Id = uManager.id;
    kitchenA1Id = uKitchen.id;
    kitchenA1Client = uKitchen.client;

    await adminClient.from("tenants").insert({ id: tenantAId, name: "KS Tenant" });
    await adminClient.from("outlets").insert([
      { id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" },
      { id: outletA2Id, tenant_id: tenantAId, name: "Outlet A2" },
    ]);
    await adminClient.from("tenant_members").insert([
      { tenant_id: tenantAId, user_id: ownerAId, role: "owner", outlet_id: null },
      { tenant_id: tenantAId, user_id: managerA1Id, role: "manager", outlet_id: outletA1Id },
      { tenant_id: tenantAId, user_id: kitchenA1Id, role: "kitchen", outlet_id: outletA1Id },
    ]);
    await adminClient.from("menu_categories").insert({
      id: catAId,
      tenant_id: tenantAId,
      name: "Mains",
      sort_order: 1,
    });
    await adminClient.from("menu_items").insert({
      id: itemAId,
      tenant_id: tenantAId,
      category_id: catAId,
      name: "Tandoori Roti",
      base_price_paise: 4000,
      gst_rate_bps: 500,
      is_veg: true,
    });
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient.from("item_station_assignments").delete().eq("tenant_id", tenantAId);
    await adminClient.from("kitchen_stations").delete().eq("tenant_id", tenantAId);
    await adminClient.from("menu_items").delete().eq("tenant_id", tenantAId);
    await adminClient.from("menu_categories").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenant_members").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlets").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenants").delete().eq("id", tenantAId);
    await Promise.all(userIds.map((id) => adminClient.auth.admin.deleteUser(id)));
  });

  it("auto-creates a default station for new outlets and keeps stations read-only under RLS", async () => {
    const { data: stations } = await ownerAClient
      .from("kitchen_stations")
      .select("outlet_id, name, is_default")
      .eq("is_default", true);
    expect(stations?.length).toBe(2);

    const { error: directErr } = await ownerAClient.from("kitchen_stations").insert({
      tenant_id: tenantAId,
      outlet_id: outletA1Id,
      name: "Direct Bar",
      is_default: false,
    });
    expect(directErr).not.toBeNull();
  });

  it("allows owner to create, rename, and assign stations, while denying kitchen role", async () => {
    const created = await adminClient.rpc("create_kitchen_station", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_name: "Grill",
    });
    expect(created.error).toBeNull();

    const renamed = await adminClient.rpc("rename_kitchen_station", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_station_id: created.data.id,
      p_name: "Tandoor & Grill",
    });
    expect(renamed.error).toBeNull();
    expect(renamed.data.name).toBe("Tandoor & Grill");

    const assigned = await adminClient.rpc("assign_item_station", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_item_id: itemAId,
      p_station_id: created.data.id,
    });
    expect(assigned.error).toBeNull();

    const kitchenDenied = await adminClient.rpc("create_kitchen_station", {
      p_actor_id: kitchenA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_name: "Unauthorized",
    });
    expect(kitchenDenied.error).not.toBeNull();

    const { data: kitchenStations } = await kitchenA1Client
      .from("kitchen_stations")
      .select("outlet_id");
    expect(kitchenStations?.every((s) => s.outlet_id === outletA1Id)).toBe(true);

    const { data: a2Stations } = await adminClient
      .from("kitchen_stations")
      .select("id")
      .eq("outlet_id", outletA2Id)
      .limit(1);
    const a2StationId = a2Stations![0]!.id;

    const mgrCreateOther = await adminClient.rpc("create_kitchen_station", {
      p_actor_id: managerA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA2Id,
      p_name: "Cross-Outlet Grill",
    });
    expect(mgrCreateOther.error).not.toBeNull();

    const mgrRenameOther = await adminClient.rpc("rename_kitchen_station", {
      p_actor_id: managerA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA2Id,
      p_station_id: a2StationId,
      p_name: "Hijacked",
    });
    expect(mgrRenameOther.error).not.toBeNull();

    const mgrAssignOther = await adminClient.rpc("assign_item_station", {
      p_actor_id: managerA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA2Id,
      p_item_id: itemAId,
      p_station_id: a2StationId,
    });
    expect(mgrAssignOther.error).not.toBeNull();
  });
});
