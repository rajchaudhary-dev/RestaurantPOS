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

describe("RLS & RPC bills, sequential bill numbers, and concurrency", () => {
  let adminClient: SupabaseClient;
  let ownerAClient: SupabaseClient;

  let ownerAId = "";
  const userIds: string[] = [];

  const tenantAId = crypto.randomUUID();
  const outletA1Id = crypto.randomUUID();
  const orderIds: string[] = [];

  beforeAll(async () => {
    const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
    const anonKey = requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
    const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");

    adminClient = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = Date.now();
    const password = `TestPass!${suffix}`;
    const email = `bill-owner-${suffix}@example.com`;
    const res = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (res.error || !res.data.user) throw res.error ?? new Error("owner");
    ownerAId = res.data.user.id;
    userIds.push(ownerAId);

    ownerAClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const signIn = await ownerAClient.auth.signInWithPassword({ email, password });
    if (signIn.error || !signIn.data.session) {
      throw new Error(
        `signInWithPassword failed (${signIn.error?.status ?? "no-session"}): ${signIn.error?.message ?? "missing session"}`
      );
    }

    await adminClient.from("tenants").insert({ id: tenantAId, name: "Bill Tenant" });
    await adminClient.from("outlets").insert({ id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" });
    await adminClient.from("tenant_members").insert({
      tenant_id: tenantAId,
      user_id: ownerAId,
      role: "owner",
      outlet_id: null,
    });

    // Create 5 takeaway orders
    for (let i = 0; i < 5; i++) {
      const ord = await adminClient.rpc("create_order", {
        p_actor_id: ownerAId,
        p_tenant_id: tenantAId,
        p_outlet_id: outletA1Id,
        p_table_id: null,
        p_idempotency_key: `bill-ord-${i}`,
        p_request_hash: `h-${i}`,
        p_notes: "",
        p_lines: [
          {
            item_id: null,
            variant_id: null,
            combo_id: null,
            name_snapshot: "Item",
            variant_name_snapshot: null,
            modifiers_snapshot: [],
            unit_price_paise: i === 4 ? 0 : 10100,
            quantity: 1,
            gst_rate_bps: 500,
            notes: "",
          },
        ],
      });
      if (ord.error) throw ord.error;
      const kotRes = await adminClient.rpc("send_to_kitchen", {
        p_actor_id: ownerAId,
        p_tenant_id: tenantAId,
        p_outlet_id: outletA1Id,
        p_order_id: ord.data.id,
        p_idempotency_key: `bill-kot-${i}`,
        p_request_hash: `kh-${i}`,
        p_line_stations: [],
      });
      if (kotRes.error) throw kotRes.error;
      orderIds.push(ord.data.id);
    }
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient.from("bills").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlet_bill_counters").delete().eq("outlet_id", outletA1Id);
    await adminClient.from("order_lines").delete().eq("tenant_id", tenantAId);
    await adminClient.from("orders").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenant_members").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlets").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenants").delete().eq("id", tenantAId);
    await Promise.all(userIds.map((id) => adminClient.auth.admin.deleteUser(id)));
  });

  it("keeps bills read-only under RLS", async () => {
    const { error } = await ownerAClient.from("bills").insert({
      tenant_id: tenantAId,
      outlet_id: outletA1Id,
      order_id: orderIds[0]!,
      bill_number: 999,
      subtotal_paise: 10000,
      discount_paise: 0,
      cgst_paise: 250,
      sgst_paise: 250,
      total_paise: 10500,
    });
    expect(error).not.toBeNull();
  });

  it("generates sequential bill numbers safely under concurrent requests and returns existing bill on retry", async () => {
    const results = await Promise.all(
      orderIds.slice(0, 4).map((orderId) =>
        adminClient.rpc("generate_bill", {
          p_actor_id: ownerAId,
          p_tenant_id: tenantAId,
          p_outlet_id: outletA1Id,
          p_order_id: orderId,
        })
      )
    );

    for (const r of results) {
      expect(r.error).toBeNull();
    }

    const billNumbers = results.map((r) => r.data.bill_number).sort((a, b) => a - b);
    expect(billNumbers).toEqual([1, 2, 3, 4]);
    expect(results[0]!.data.cgst_paise).toBe(253);
    expect(results[0]!.data.sgst_paise).toBe(253);
    expect(results[0]!.data.total_paise).toBe(10606);

    // Retry generate_bill returns existing bill with same bill_number
    const retry = await adminClient.rpc("generate_bill", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: orderIds[0]!,
    });
    expect(retry.error).toBeNull();
    expect(retry.data.id).toBe(results[0]!.data.id);
    expect(retry.data.bill_number).toBe(results[0]!.data.bill_number);
  });

  it("marks a zero-total bill as paid without a payment row", async () => {
    const zeroBill = await adminClient.rpc("generate_bill", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: orderIds[4]!,
    });
    expect(zeroBill.error).toBeNull();
    expect(zeroBill.data.total_paise).toBe(0);
    expect(zeroBill.data.status).toBe("paid");
  });

  it("groups lines by GST rate before rounding and allocates pre-tax discounts via largest-remainder", async () => {
    // Order 1: two 5% lines of 5050 + one 18% line of 10000 -> grouped 5% = 10100 (CGST 253), 18% = 10000 (CGST 900) -> CGST 1153
    const ord1 = await adminClient.rpc("create_order", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_table_id: null,
      p_idempotency_key: "bill-grp-1",
      p_request_hash: "bg-1",
      p_notes: "",
      p_lines: [
        { item_id: null, variant_id: null, combo_id: null, name_snapshot: "A", variant_name_snapshot: null, modifiers_snapshot: [], unit_price_paise: 5050, quantity: 1, gst_rate_bps: 500, notes: "" },
        { item_id: null, variant_id: null, combo_id: null, name_snapshot: "B", variant_name_snapshot: null, modifiers_snapshot: [], unit_price_paise: 5050, quantity: 1, gst_rate_bps: 500, notes: "" },
        { item_id: null, variant_id: null, combo_id: null, name_snapshot: "C", variant_name_snapshot: null, modifiers_snapshot: [], unit_price_paise: 10000, quantity: 1, gst_rate_bps: 1800, notes: "" },
      ],
    });
    expect(ord1.error).toBeNull();
    await adminClient.rpc("send_to_kitchen", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord1.data.id,
      p_idempotency_key: "bill-grp-kot-1",
      p_request_hash: "bgk-1",
      p_line_stations: [],
    });

    const grpBill = await adminClient.rpc("generate_bill", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord1.data.id,
    });
    expect(grpBill.error).toBeNull();
    expect(grpBill.data.subtotal_paise).toBe(20100);
    expect(grpBill.data.cgst_paise).toBe(1153);
    expect(grpBill.data.sgst_paise).toBe(1153);
    expect(grpBill.data.total_paise).toBe(22406);

    // Order 2: 10000 @ 5% + 20000 @ 18%, discount 3000 -> shares 1000 & 2000 -> taxable 9000 @ 5% (225) + 18000 @ 18% (1620) -> CGST 1845
    const ord2 = await adminClient.rpc("create_order", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_table_id: null,
      p_idempotency_key: "bill-disc-1",
      p_request_hash: "bd-1",
      p_notes: "",
      p_lines: [
        { item_id: null, variant_id: null, combo_id: null, name_snapshot: "D", variant_name_snapshot: null, modifiers_snapshot: [], unit_price_paise: 10000, quantity: 1, gst_rate_bps: 500, notes: "" },
        { item_id: null, variant_id: null, combo_id: null, name_snapshot: "E", variant_name_snapshot: null, modifiers_snapshot: [], unit_price_paise: 20000, quantity: 1, gst_rate_bps: 1800, notes: "" },
      ],
    });
    expect(ord2.error).toBeNull();
    await adminClient.rpc("send_to_kitchen", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord2.data.id,
      p_idempotency_key: "bill-disc-kot-1",
      p_request_hash: "bdk-1",
      p_line_stations: [],
    });

    const rawBill = await adminClient.rpc("generate_bill", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord2.data.id,
    });
    expect(rawBill.error).toBeNull();

    const discBill = await adminClient.rpc("apply_bill_discount", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_bill_id: rawBill.data.id,
      p_discount_paise: 3000,
      p_reason: "Promo",
    });
    expect(discBill.error).toBeNull();
    expect(discBill.data.subtotal_paise).toBe(30000);
    expect(discBill.data.discount_paise).toBe(3000);
    expect(discBill.data.cgst_paise).toBe(1845);
    expect(discBill.data.sgst_paise).toBe(1845);
    expect(discBill.data.total_paise).toBe(30690);

    // 100% discount zeroes tax and total
    const fullDisc = await adminClient.rpc("apply_bill_discount", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_bill_id: rawBill.data.id,
      p_discount_paise: 30000,
      p_reason: "Comp",
    });
    expect(fullDisc.error).toBeNull();
    expect(fullDisc.data.cgst_paise).toBe(0);
    expect(fullDisc.data.sgst_paise).toBe(0);
    expect(fullDisc.data.total_paise).toBe(0);
    expect(fullDisc.data.status).toBe("paid");
  });
});
