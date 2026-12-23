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

describe("Phase 3 fixes (0013_phase3_fixes.sql)", () => {
  let adminClient: SupabaseClient;
  let ownerAId = "";
  const userIds: string[] = [];

  const tenantAId = crypto.randomUUID();
  const outletA1Id = crypto.randomUUID();
  const catAId = crypto.randomUUID();
  const itemNoVarId = crypto.randomUUID();
  const comboId = crypto.randomUUID();
  let table1Id = "";

  beforeAll(async () => {
    const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
    const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");

    adminClient = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = Date.now();
    const password = `TestPass!${suffix}`;
    const res = await adminClient.auth.admin.createUser({
      email: `p3fix-${suffix}@example.com`,
      password,
      email_confirm: true,
    });
    if (res.error || !res.data.user) throw res.error ?? new Error("owner");
    ownerAId = res.data.user.id;
    userIds.push(ownerAId);

    await adminClient.from("tenants").insert({ id: tenantAId, name: "P3 Fix Tenant" });
    await adminClient.from("outlets").insert({ id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" });
    await adminClient.from("tenant_members").insert({
      tenant_id: tenantAId,
      user_id: ownerAId,
      role: "owner",
      outlet_id: null,
    });

    const t1 = await adminClient.rpc("create_floor_table", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_name: "Fix T1",
      p_capacity: 4,
    });
    table1Id = t1.data.id;

    await adminClient.from("menu_categories").insert({
      id: catAId,
      tenant_id: tenantAId,
      name: "Mains",
      sort_order: 1,
    });
    await adminClient.from("menu_items").insert({
      id: itemNoVarId,
      tenant_id: tenantAId,
      category_id: catAId,
      name: "Plain Rice",
      base_price_paise: 10000,
      gst_rate_bps: 500,
      is_veg: true,
    });
    await adminClient.from("combos").insert({
      id: comboId,
      tenant_id: tenantAId,
      name: "Rice Combo",
      price_paise: 9000,
      gst_rate_bps: 500,
      is_veg: true,
    });
    await adminClient.from("combo_items").insert({
      tenant_id: tenantAId,
      combo_id: comboId,
      item_id: itemNoVarId,
      variant_id: null,
      quantity: 1,
    });
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient.from("audit_logs").delete().eq("tenant_id", tenantAId);
    await adminClient.from("payments").delete().eq("tenant_id", tenantAId);
    await adminClient.from("bills").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlet_bill_counters").delete().eq("outlet_id", outletA1Id);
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

  it("does not free a reused table when voiding an old zero-total (paid) order", async () => {
    // 1. Create a zero-price order on table1 and bill it (marks paid & frees table1)
    const zeroOrd = await adminClient.rpc("create_order", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_table_id: table1Id,
      p_idempotency_key: "zero-ord-1",
      p_request_hash: "zh-1",
      p_notes: "",
      p_lines: [
        {
          item_id: null,
          variant_id: null,
          combo_id: null,
          name_snapshot: "Free Sample",
          variant_name_snapshot: null,
          modifiers_snapshot: [],
          unit_price_paise: 0,
          quantity: 1,
          gst_rate_bps: 500,
          notes: "",
        },
      ],
    });
    expect(zeroOrd.error).toBeNull();

    await adminClient.rpc("send_to_kitchen", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: zeroOrd.data.id,
      p_idempotency_key: "zero-kot-1",
      p_request_hash: "zkh-1",
      p_line_stations: [],
    });

    const zeroBill = await adminClient.rpc("generate_bill", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: zeroOrd.data.id,
    });
    expect(zeroBill.error).toBeNull();
    expect(zeroBill.data.status).toBe("paid");

    // 2. Reuse table1 for a new open order (table1 is now occupied)
    const newOrd = await adminClient.rpc("create_order", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_table_id: table1Id,
      p_idempotency_key: "reuse-ord-2",
      p_request_hash: "rh-2",
      p_notes: "",
      p_lines: [
        {
          item_id: null,
          variant_id: null,
          combo_id: null,
          name_snapshot: "Paid Dish",
          variant_name_snapshot: null,
          modifiers_snapshot: [],
          unit_price_paise: 10000,
          quantity: 1,
          gst_rate_bps: 500,
          notes: "",
        },
      ],
    });
    expect(newOrd.error).toBeNull();

    // 3. Void the old zero-total order; table1 must remain occupied!
    const voidOld = await adminClient.rpc("void_order_or_bill", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: zeroOrd.data.id,
      p_reason: "Cleanup old zero order",
    });
    expect(voidOld.error).toBeNull();

    const { data: tableRow } = await adminClient
      .from("floor_tables")
      .select("status")
      .eq("id", table1Id)
      .single();
    expect(tableRow?.status).toBe("occupied");
  });

  it("handles simultaneous create_order and record_payment retries with the same idempotency key", async () => {
    const line = [
      {
        item_id: null,
        variant_id: null,
        combo_id: null,
        name_snapshot: "Soup",
        variant_name_snapshot: null,
        modifiers_snapshot: [],
        unit_price_paise: 10000,
        quantity: 1,
        gst_rate_bps: 500,
        notes: "",
      },
    ];

    const [o1, o2] = await Promise.all([
      adminClient.rpc("create_order", {
        p_actor_id: ownerAId,
        p_tenant_id: tenantAId,
        p_outlet_id: outletA1Id,
        p_table_id: null,
        p_idempotency_key: "sim-ord-key",
        p_request_hash: "sim-ord-hash",
        p_notes: "",
        p_lines: line,
      }),
      adminClient.rpc("create_order", {
        p_actor_id: ownerAId,
        p_tenant_id: tenantAId,
        p_outlet_id: outletA1Id,
        p_table_id: null,
        p_idempotency_key: "sim-ord-key",
        p_request_hash: "sim-ord-hash",
        p_notes: "",
        p_lines: line,
      }),
    ]);
    expect(o1.error).toBeNull();
    expect(o2.error).toBeNull();
    expect(o1.data.id).toBe(o2.data.id);

    await adminClient.rpc("send_to_kitchen", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: o1.data.id,
      p_idempotency_key: "sim-kot-1",
      p_request_hash: "skh-1",
      p_line_stations: [],
    });

    const bill = await adminClient.rpc("generate_bill", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: o1.data.id,
    });
    expect(bill.error).toBeNull();

    const [p1, p2] = await Promise.all([
      adminClient.rpc("record_payment", {
        p_actor_id: ownerAId,
        p_tenant_id: tenantAId,
        p_outlet_id: outletA1Id,
        p_bill_id: bill.data.id,
        p_method: "upi",
        p_amount_paise: 10500,
        p_idempotency_key: "sim-pay-key",
        p_request_hash: "sim-pay-hash",
      }),
      adminClient.rpc("record_payment", {
        p_actor_id: ownerAId,
        p_tenant_id: tenantAId,
        p_outlet_id: outletA1Id,
        p_bill_id: bill.data.id,
        p_method: "upi",
        p_amount_paise: 10500,
        p_idempotency_key: "sim-pay-key",
        p_request_hash: "sim-pay-hash",
      }),
    ]);
    expect(p1.error).toBeNull();
    expect(p2.error).toBeNull();
    expect(p1.data.id).toBe(p2.data.id);
  });

  it("blocks adding a variant to an item already used in a combo without a variant_id", async () => {
    const { error } = await adminClient.from("menu_variants").insert({
      tenant_id: tenantAId,
      item_id: itemNoVarId,
      name: "Large",
      price_paise: 15000,
      sort_order: 1,
    });
    expect(error).not.toBeNull();
    expect(error?.message).toMatch(/combo/i);
  });
});
