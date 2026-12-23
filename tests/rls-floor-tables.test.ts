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

describe("RLS & RPC floor_tables", () => {
  let adminClient: SupabaseClient;
  let anonClient: SupabaseClient;
  let ownerAClient: SupabaseClient;
  let managerA1Client: SupabaseClient;
  let cashierA1Client: SupabaseClient;

  let ownerAId = "";
  let managerA1Id = "";
  let cashierA1Id = "";
  const userIds: string[] = [];

  const tenantAId = crypto.randomUUID();
  const tenantBId = crypto.randomUUID();
  const outletA1Id = crypto.randomUUID();
  const outletA2Id = crypto.randomUUID();
  const outletB1Id = crypto.randomUUID();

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
      const email = `tbl-${tag}-${suffix}@example.com`;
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
    ownerAId = uOwnerA.id;
    ownerAClient = uOwnerA.client;
    managerA1Id = uManagerA1.id;
    managerA1Client = uManagerA1.client;
    cashierA1Id = uCashierA1.id;
    cashierA1Client = uCashierA1.client;

    await adminClient.from("tenants").insert([
      { id: tenantAId, name: "Floor Tenant A" },
      { id: tenantBId, name: "Floor Tenant B" },
    ]);
    await adminClient.from("outlets").insert([
      { id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" },
      { id: outletA2Id, tenant_id: tenantAId, name: "Outlet A2" },
      { id: outletB1Id, tenant_id: tenantBId, name: "Outlet B1" },
    ]);
    await adminClient.from("tenant_members").insert([
      { tenant_id: tenantAId, user_id: ownerAId, role: "owner", outlet_id: null },
      { tenant_id: tenantAId, user_id: managerA1Id, role: "manager", outlet_id: outletA1Id },
      { tenant_id: tenantAId, user_id: cashierA1Id, role: "cashier", outlet_id: outletA1Id },
    ]);
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient.from("floor_tables").delete().in("tenant_id", [tenantAId, tenantBId]);
    await adminClient.from("tenant_members").delete().in("tenant_id", [tenantAId, tenantBId]);
    await adminClient.from("outlets").delete().in("tenant_id", [tenantAId, tenantBId]);
    await adminClient.from("tenants").delete().in("id", [tenantAId, tenantBId]);
    await Promise.all(userIds.map((id) => adminClient.auth.admin.deleteUser(id)));
  });

  it("denies anon access and denies direct writes under RLS even for owner", async () => {
    const { data: anonTables } = await anonClient.from("floor_tables").select("id");
    expect(anonTables ?? []).toEqual([]);

    const { error: directInsertErr } = await ownerAClient.from("floor_tables").insert({
      tenant_id: tenantAId,
      outlet_id: outletA1Id,
      name: "Direct T1",
      capacity: 4,
    });
    expect(directInsertErr).not.toBeNull();

    // Authenticated user cannot call service_role RPC directly
    const { error: rpcErr } = await ownerAClient.rpc("create_floor_table", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_name: "RPC T1",
      p_capacity: 4,
    });
    expect(rpcErr).not.toBeNull();
  });

  it("creates tables via service_role RPC with role/outlet checks and scopes reads", async () => {
    // Owner can create in Outlet A1 and Outlet A2
    const t1 = await adminClient.rpc("create_floor_table", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_name: "T1",
      p_capacity: 4,
    });
    expect(t1.error).toBeNull();

    const t2 = await adminClient.rpc("create_floor_table", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA2Id,
      p_name: "T2",
      p_capacity: 2,
    });
    expect(t2.error).toBeNull();

    // Manager A1 can create in A1, denied in A2
    const mgrA1Ok = await adminClient.rpc("create_floor_table", {
      p_actor_id: managerA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_name: "T3",
      p_capacity: 6,
    });
    expect(mgrA1Ok.error).toBeNull();

    const mgrA2Denied = await adminClient.rpc("create_floor_table", {
      p_actor_id: managerA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA2Id,
      p_name: "T4",
      p_capacity: 4,
    });
    expect(mgrA2Denied.error).not.toBeNull();

    // Cashier cannot create tables
    const cashierDenied = await adminClient.rpc("create_floor_table", {
      p_actor_id: cashierA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_name: "T5",
      p_capacity: 4,
    });
    expect(cashierDenied.error).not.toBeNull();

    // Owner sees both A1 and A2; cashier sees only A1
    const { data: ownerRows } = await ownerAClient.from("floor_tables").select("name");
    expect(ownerRows?.map((r) => r.name).sort()).toEqual(["T1", "T2", "T3"]);

    const { data: cashierRows } = await cashierA1Client.from("floor_tables").select("name");
    expect(cashierRows?.map((r) => r.name).sort()).toEqual(["T1", "T3"]);
  });
});
