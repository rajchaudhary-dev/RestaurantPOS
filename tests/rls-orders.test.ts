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

describe("RLS & RPC orders, order_lines, and table concurrency", () => {
  let adminClient: SupabaseClient;
  let ownerAClient: SupabaseClient;
  let waiterA1Client: SupabaseClient;

  let ownerAId = "";
  let waiterA1Id = "";
  const userIds: string[] = [];

  const tenantAId = crypto.randomUUID();
  const outletA1Id = crypto.randomUUID();
  const catAId = crypto.randomUUID();
  const itemWithVarId = crypto.randomUUID();
  const variantId = crypto.randomUUID();
  const comboId = crypto.randomUUID();
  let table1Id = "";
  let table2Id = "";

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
      const email = `ord-${tag}-${suffix}@example.com`;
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

    const [uOwnerA, uWaiterA1] = await Promise.all([
      createUser("owner-a"),
      createUser("waiter-a1"),
    ]);
    ownerAId = uOwnerA.id;
    ownerAClient = uOwnerA.client;
    waiterA1Id = uWaiterA1.id;
    waiterA1Client = uWaiterA1.client;

    await adminClient.from("tenants").insert({ id: tenantAId, name: "Ord Tenant A" });
    await adminClient.from("outlets").insert({ id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" });
    await adminClient.from("tenant_members").insert([
      { tenant_id: tenantAId, user_id: ownerAId, role: "owner", outlet_id: null },
      { tenant_id: tenantAId, user_id: waiterA1Id, role: "waiter", outlet_id: outletA1Id },
    ]);

    const t1 = await adminClient.rpc("create_floor_table", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_name: "Table 1",
      p_capacity: 4,
    });
    table1Id = t1.data.id;

    const t2 = await adminClient.rpc("create_floor_table", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_name: "Table 2",
      p_capacity: 4,
    });
    table2Id = t2.data.id;

    await adminClient.from("menu_categories").insert({
      id: catAId,
      tenant_id: tenantAId,
      name: "Mains",
      sort_order: 1,
    });
    await adminClient.from("menu_items").insert({
      id: itemWithVarId,
      tenant_id: tenantAId,
      category_id: catAId,
      name: "Pizza",
      base_price_paise: 20000,
      gst_rate_bps: 500,
      is_veg: true,
    });
    await adminClient.from("menu_variants").insert({
      id: variantId,
      tenant_id: tenantAId,
      item_id: itemWithVarId,
      name: "Regular",
      price_paise: 25000,
      sort_order: 1,
    });
    await adminClient.from("combos").insert({
      id: comboId,
      tenant_id: tenantAId,
      name: "Combo 1",
      price_paise: 24000,
      gst_rate_bps: 500,
      is_veg: true,
    });
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient.from("order_lines").delete().eq("tenant_id", tenantAId);
    await adminClient.from("orders").delete().eq("tenant_id", tenantAId);
    await adminClient.from("combo_items").delete().eq("tenant_id", tenantAId);
    await adminClient.from("combos").delete().eq("tenant_id", tenantAId);
    await adminClient.from("menu_variants").delete().eq("tenant_id", tenantAId);
    await adminClient.from("menu_items").delete().eq("tenant_id", tenantAId);
    await adminClient.from("menu_categories").delete().eq("tenant_id", tenantAId);
    await adminClient.from("floor_tables").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenant_members").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlets").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenants").delete().eq("id", tenantAId);
    await Promise.all(userIds.map((id) => adminClient.auth.admin.deleteUser(id)));
  });

  it("rejects saving a combo_items row without variant_id when item has variants", async () => {
    const { error } = await adminClient.from("combo_items").insert({
      tenant_id: tenantAId,
      combo_id: comboId,
      item_id: itemWithVarId,
      variant_id: null,
      quantity: 1,
    });
    expect(error).not.toBeNull();
  });

  it("keeps orders and order_lines read-only under RLS", async () => {
    const { error: directOrdErr } = await ownerAClient.from("orders").insert({
      tenant_id: tenantAId,
      outlet_id: outletA1Id,
      table_id: table1Id,
      idempotency_key: "direct-1",
      request_hash: "h1",
      created_by: ownerAId,
    });
    expect(directOrdErr).not.toBeNull();
  });

  it("enforces idempotency, payload mismatch rejection, line edits, transfer, and concurrent table occupancy", async () => {
    const lines = [
      {
        item_id: itemWithVarId,
        variant_id: variantId,
        combo_id: null,
        name_snapshot: "Pizza",
        variant_name_snapshot: "Regular",
        modifiers_snapshot: [],
        unit_price_paise: 25000,
        quantity: 1,
        gst_rate_bps: 500,
        notes: "",
      },
    ];

    // Concurrent create_order on the same table1Id with different idempotency keys:
    // Exactly one must succeed and the other must fail!
    const [c1, c2] = await Promise.all([
      adminClient.rpc("create_order", {
        p_actor_id: waiterA1Id,
        p_tenant_id: tenantAId,
        p_outlet_id: outletA1Id,
        p_table_id: table1Id,
        p_idempotency_key: "occ-1",
        p_request_hash: "hash-a",
        p_notes: "",
        p_lines: lines,
      }),
      adminClient.rpc("create_order", {
        p_actor_id: waiterA1Id,
        p_tenant_id: tenantAId,
        p_outlet_id: outletA1Id,
        p_table_id: table1Id,
        p_idempotency_key: "occ-2",
        p_request_hash: "hash-a",
        p_notes: "",
        p_lines: lines,
      }),
    ]);

    const successes = [c1, c2].filter((r) => r.error === null);
    const failures = [c1, c2].filter((r) => r.error !== null);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    const winner = successes[0]!.data;
    const winnerKey = winner.idempotency_key;

    // Retry with same key & same hash returns existing order
    const retryOk = await adminClient.rpc("create_order", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_table_id: table1Id,
      p_idempotency_key: winnerKey,
      p_request_hash: "hash-a",
      p_notes: "",
      p_lines: lines,
    });
    expect(retryOk.error).toBeNull();
    expect(retryOk.data.id).toBe(winner.id);

    // Reusing key with different hash is an error
    const retryMismatch = await adminClient.rpc("create_order", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_table_id: table1Id,
      p_idempotency_key: winnerKey,
      p_request_hash: "hash-DIFFERENT",
      p_notes: "",
      p_lines: lines,
    });
    expect(retryMismatch.error).not.toBeNull();

    // Add line, update qty, remove line
    const added = await adminClient.rpc("add_order_line", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: winner.id,
      p_line: lines[0],
    });
    expect(added.error).toBeNull();

    const updated = await adminClient.rpc("update_order_line_qty", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: winner.id,
      p_line_id: added.data.id,
      p_quantity: 3,
    });
    expect(updated.error).toBeNull();
    expect(updated.data.quantity).toBe(3);

    const removed = await adminClient.rpc("remove_order_line", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: winner.id,
      p_line_id: added.data.id,
    });
    expect(removed.error).toBeNull();

    // Transfer table1 -> table2
    const transferred = await adminClient.rpc("transfer_order_table", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: winner.id,
      p_target_table_id: table2Id,
    });
    expect(transferred.error).toBeNull();
    expect(transferred.data.table_id).toBe(table2Id);

    const { data: tables } = await waiterA1Client
      .from("floor_tables")
      .select("id, status");
    const t1Row = tables?.find((t) => t.id === table1Id);
    const t2Row = tables?.find((t) => t.id === table2Id);
    expect(t1Row?.status).toBe("available");
    expect(t2Row?.status).toBe("occupied");
  });
});
