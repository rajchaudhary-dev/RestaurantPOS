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

  const tenantAId = crypto.randomUUID();
  const tenantBId = crypto.randomUUID();
  const outletA1Id = crypto.randomUUID();
  const outletA2Id = crypto.randomUUID();
  const outletB1Id = crypto.randomUUID();
  const itemA1Id = crypto.randomUUID();
  const itemA2Id = crypto.randomUUID();
  const itemB1Id = crypto.randomUUID();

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

    const [uOwnerA, uStaffA1, uOwnerB] = await Promise.all([
      createUser("owner-a"),
      createUser("staff-a1"),
      createUser("owner-b"),
    ]);
    ownerAId = uOwnerA.id;
    ownerAClient = uOwnerA.client;
    staffA1Id = uStaffA1.id;
    staffA1Client = uStaffA1.client;
    ownerBId = uOwnerB.id;
    ownerBClient = uOwnerB.client;

    const { error: tenantsErr } = await adminClient.from("tenants").insert([
      { id: tenantAId, name: "Tenant A" },
      { id: tenantBId, name: "Tenant B" },
    ]);
    if (tenantsErr) throw tenantsErr;

    const { error: outletsErr } = await adminClient.from("outlets").insert([
      { id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" },
      { id: outletA2Id, tenant_id: tenantAId, name: "Outlet A2" },
      { id: outletB1Id, tenant_id: tenantBId, name: "Outlet B1" },
    ]);
    if (outletsErr) throw outletsErr;

    const { error: membersErr } = await adminClient
      .from("tenant_members")
      .insert([
        { tenant_id: tenantAId, user_id: ownerAId, role: "owner", outlet_id: null },
        { tenant_id: tenantAId, user_id: staffA1Id, role: "cashier", outlet_id: outletA1Id },
        { tenant_id: tenantBId, user_id: ownerBId, role: "owner", outlet_id: null },
      ]);
    if (membersErr) throw membersErr;

    const { error: itemsErr } = await adminClient.from("tenant_items").insert([
      { id: itemA1Id, tenant_id: tenantAId, outlet_id: outletA1Id, label: "A1 Item" },
      { id: itemA2Id, tenant_id: tenantAId, outlet_id: outletA2Id, label: "A2 Item" },
      { id: itemB1Id, tenant_id: tenantBId, outlet_id: outletB1Id, label: "B1 Item" },
    ]);
    if (itemsErr) throw itemsErr;
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient
      .from("tenant_items")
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
    if (ownerAId) await adminClient.auth.admin.deleteUser(ownerAId);
    if (staffA1Id) await adminClient.auth.admin.deleteUser(staffA1Id);
    if (ownerBId) await adminClient.auth.admin.deleteUser(ownerBId);
  });

  it("allows owner to see all outlets and items in their tenant, but not another tenant's", async () => {
    const { data: outlets, error: outletsErr } = await ownerAClient
      .from("outlets")
      .select("id")
      .order("name");
    expect(outletsErr).toBeNull();
    expect(outlets?.map((o) => o.id).sort()).toEqual([outletA1Id, outletA2Id].sort());

    const { data: items, error: itemsErr } = await ownerAClient
      .from("tenant_items")
      .select("id");
    expect(itemsErr).toBeNull();
    expect(items?.map((i) => i.id).sort()).toEqual([itemA1Id, itemA2Id].sort());
  });

  it("denies cross-tenant read, update, insert, and delete", async () => {
    const readRes = await ownerAClient
      .from("tenant_items")
      .select("id")
      .eq("id", itemB1Id);
    expect(readRes.error).toBeNull();
    expect(readRes.data).toEqual([]);

    const updateRes = await ownerAClient
      .from("tenant_items")
      .update({ label: "Hacked" })
      .eq("id", itemB1Id)
      .select();
    expect(updateRes.error).toBeNull();
    expect(updateRes.data).toEqual([]);

    const insertRes = await ownerAClient.from("tenant_items").insert({
      tenant_id: tenantBId,
      outlet_id: outletB1Id,
      label: "Cross-tenant insert",
    });
    expect(insertRes.error).not.toBeNull();

    const deleteRes = await ownerAClient
      .from("tenant_items")
      .delete()
      .eq("id", itemB1Id)
      .select();
    expect(deleteRes.error).toBeNull();
    expect(deleteRes.data).toEqual([]);

    const verifyB = await ownerBClient
      .from("tenant_items")
      .select("label")
      .eq("id", itemB1Id)
      .single();
    expect(verifyB.data?.label).toBe("B1 Item");
  });

  it("scopes staff to their assigned outlet and denies cross-outlet access", async () => {
    const { data: outlets, error: outletsErr } = await staffA1Client
      .from("outlets")
      .select("id");
    expect(outletsErr).toBeNull();
    expect(outlets?.map((o) => o.id)).toEqual([outletA1Id]);

    const { data: ownItems } = await staffA1Client
      .from("tenant_items")
      .select("id")
      .eq("id", itemA1Id);
    expect(ownItems).toHaveLength(1);

    const { data: otherOutletRead } = await staffA1Client
      .from("tenant_items")
      .select("id")
      .eq("id", itemA2Id);
    expect(otherOutletRead).toEqual([]);

    const { data: otherOutletUpdate } = await staffA1Client
      .from("tenant_items")
      .update({ label: "Hacked A2" })
      .eq("id", itemA2Id)
      .select();
    expect(otherOutletUpdate).toEqual([]);

    const { error: otherOutletInsertErr } = await staffA1Client
      .from("tenant_items")
      .insert({
        tenant_id: tenantAId,
        outlet_id: outletA2Id,
        label: "Cross-outlet insert",
      });
    expect(otherOutletInsertErr).not.toBeNull();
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
