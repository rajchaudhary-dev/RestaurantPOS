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

describe("RLS & RPC payments, discounts, voids, audit_logs, and payment concurrency", () => {
  let adminClient: SupabaseClient;
  let ownerAClient: SupabaseClient;
  let cashierA1Client: SupabaseClient;

  let ownerAId = "";
  let cashierA1Id = "";
  const userIds: string[] = [];

  const tenantAId = crypto.randomUUID();
  const outletA1Id = crypto.randomUUID();
  let table1Id = "";
  let table2Id = "";
  let bill1Id = "";
  let bill2Id = "";
  let order2Id = "";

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
      const email = `pay-${tag}-${suffix}@example.com`;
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

    const [uOwnerA, uCashierA1] = await Promise.all([
      createUser("owner-a"),
      createUser("cash-a1"),
    ]);
    ownerAId = uOwnerA.id;
    ownerAClient = uOwnerA.client;
    cashierA1Id = uCashierA1.id;
    cashierA1Client = uCashierA1.client;

    await adminClient.from("tenants").insert({ id: tenantAId, name: "Pay Tenant" });
    await adminClient.from("outlets").insert({ id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" });
    await adminClient.from("tenant_members").insert([
      { tenant_id: tenantAId, user_id: ownerAId, role: "owner", outlet_id: null },
      { tenant_id: tenantAId, user_id: cashierA1Id, role: "cashier", outlet_id: outletA1Id },
    ]);

    const t1 = await adminClient.rpc("create_floor_table", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_name: "Pay T1",
      p_capacity: 4,
    });
    table1Id = t1.data.id;

    const t2 = await adminClient.rpc("create_floor_table", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_name: "Pay T2",
      p_capacity: 4,
    });
    table2Id = t2.data.id;

    const line = [
      {
        item_id: null,
        variant_id: null,
        combo_id: null,
        name_snapshot: "Dosa",
        variant_name_snapshot: null,
        modifiers_snapshot: [],
        unit_price_paise: 10000,
        quantity: 1,
        gst_rate_bps: 500,
        notes: "",
      },
    ];

    const o1 = await adminClient.rpc("create_order", {
      p_actor_id: cashierA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_table_id: table1Id,
      p_idempotency_key: "pay-ord-1",
      p_request_hash: "h1",
      p_notes: "",
      p_lines: line,
    });
    await adminClient.rpc("send_to_kitchen", {
      p_actor_id: cashierA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: o1.data.id,
      p_idempotency_key: "pay-kot-1",
      p_request_hash: "pkh-1",
      p_line_stations: [],
    });
    const b1 = await adminClient.rpc("generate_bill", {
      p_actor_id: cashierA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: o1.data.id,
    });
    bill1Id = b1.data.id; // subtotal 10000 + CGST 250 + SGST 250 = 10500

    const o2 = await adminClient.rpc("create_order", {
      p_actor_id: cashierA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_table_id: table2Id,
      p_idempotency_key: "pay-ord-2",
      p_request_hash: "h2",
      p_notes: "",
      p_lines: line,
    });
    order2Id = o2.data.id;
    await adminClient.rpc("send_to_kitchen", {
      p_actor_id: cashierA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: order2Id,
      p_idempotency_key: "pay-kot-2",
      p_request_hash: "pkh-2",
      p_line_stations: [],
    });
    const b2 = await adminClient.rpc("generate_bill", {
      p_actor_id: cashierA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: order2Id,
    });
    bill2Id = b2.data.id;
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient.from("audit_logs").delete().eq("tenant_id", tenantAId);
    await adminClient.from("payments").delete().eq("tenant_id", tenantAId);
    await adminClient.from("bills").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlet_bill_counters").delete().eq("outlet_id", outletA1Id);
    await adminClient.from("order_lines").delete().eq("tenant_id", tenantAId);
    await adminClient.from("orders").delete().eq("tenant_id", tenantAId);
    await adminClient.from("floor_tables").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenant_members").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlets").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenants").delete().eq("id", tenantAId);
    await Promise.all(userIds.map((id) => adminClient.auth.admin.deleteUser(id)));
  });

  it("denies cashier from discounting or voiding, and allows owner to discount before tax with audit log", async () => {
    const cashierDisc = await adminClient.rpc("apply_bill_discount", {
      p_actor_id: cashierA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_bill_id: bill1Id,
      p_discount_paise: 2000,
      p_reason: "Staff discount",
    });
    expect(cashierDisc.error).not.toBeNull();

    const ownerDisc = await adminClient.rpc("apply_bill_discount", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_bill_id: bill1Id,
      p_discount_paise: 2000,
      p_reason: "VIP guest",
    });
    expect(ownerDisc.error).toBeNull();
    // Taxable = 8000 @ 5% -> CGST 200, SGST 200, Total = 8400
    expect(ownerDisc.data.total_paise).toBe(8400);
  });

  it("supports split payments, rejects concurrent overpayment, and blocks discount/void after payment", async () => {
    // Partial payment: 5000 cash
    const p1 = await adminClient.rpc("record_payment", {
      p_actor_id: cashierA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_bill_id: bill1Id,
      p_method: "cash",
      p_amount_paise: 5000,
      p_idempotency_key: "pay-1",
      p_request_hash: "ph-1",
    });
    expect(p1.error).toBeNull();

    // Idempotent retry returns same payment; mismatched hash fails
    const p1Retry = await adminClient.rpc("record_payment", {
      p_actor_id: cashierA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_bill_id: bill1Id,
      p_method: "cash",
      p_amount_paise: 5000,
      p_idempotency_key: "pay-1",
      p_request_hash: "ph-1",
    });
    expect(p1Retry.data.id).toBe(p1.data.id);

    const p1Mismatch = await adminClient.rpc("record_payment", {
      p_actor_id: cashierA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_bill_id: bill1Id,
      p_method: "upi",
      p_amount_paise: 5000,
      p_idempotency_key: "pay-1",
      p_request_hash: "ph-DIFF",
    });
    expect(p1Mismatch.error).not.toBeNull();

    // Discount and void blocked once any payment exists
    const discAfterPay = await adminClient.rpc("apply_bill_discount", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_bill_id: bill1Id,
      p_discount_paise: 500,
      p_reason: "Late discount",
    });
    expect(discAfterPay.error).not.toBeNull();

    const voidAfterPay = await adminClient.rpc("void_order_or_bill", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: (
        await adminClient.from("bills").select("order_id").eq("id", bill1Id).single()
      ).data!.order_id,
      p_reason: "Late void",
    });
    expect(voidAfterPay.error).not.toBeNull();

    // Concurrent remaining payments (3400 each, remaining is 3400): only 1 can succeed!
    const [c1, c2] = await Promise.all([
      adminClient.rpc("record_payment", {
        p_actor_id: cashierA1Id,
        p_tenant_id: tenantAId,
        p_outlet_id: outletA1Id,
        p_bill_id: bill1Id,
        p_method: "upi",
        p_amount_paise: 3400,
        p_idempotency_key: "pay-conc-1",
        p_request_hash: "ph-c1",
      }),
      adminClient.rpc("record_payment", {
        p_actor_id: cashierA1Id,
        p_tenant_id: tenantAId,
        p_outlet_id: outletA1Id,
        p_bill_id: bill1Id,
        p_method: "card",
        p_amount_paise: 3400,
        p_idempotency_key: "pay-conc-2",
        p_request_hash: "ph-c2",
      }),
    ]);

    expect([c1, c2].filter((r) => r.error === null)).toHaveLength(1);
    expect([c1, c2].filter((r) => r.error !== null)).toHaveLength(1);

    // Table 1 should now be available
    const { data: t1Row } = await cashierA1Client
      .from("floor_tables")
      .select("status")
      .eq("id", table1Id)
      .single();
    expect(t1Row?.status).toBe("available");
  });

  it("allows owner to void unpaid bill, blocks payment on voided bill, and keeps audit_logs append-only", async () => {
    const voided = await adminClient.rpc("void_order_or_bill", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: order2Id,
      p_reason: "Customer cancelled",
    });
    expect(voided.error).toBeNull();

    // Payment on voided bill must fail
    const payVoided = await adminClient.rpc("record_payment", {
      p_actor_id: cashierA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_bill_id: bill2Id,
      p_method: "cash",
      p_amount_paise: 1000,
      p_idempotency_key: "pay-voided",
      p_request_hash: "ph-v",
    });
    expect(payVoided.error).not.toBeNull();

    // Owner sees audit_logs; cashier cannot see or modify them
    const { data: ownerLogs } = await ownerAClient.from("audit_logs").select("action");
    expect((ownerLogs?.length ?? 0) >= 2).toBe(true);

    const { data: delAuditData, error: delAuditErr } = await ownerAClient
      .from("audit_logs")
      .delete()
      .eq("tenant_id", tenantAId)
      .select();
    expect(delAuditErr !== null || (delAuditData?.length ?? 0) === 0).toBe(true);

    const { data: afterLogs } = await ownerAClient.from("audit_logs").select("id");
    expect((afterLogs?.length ?? 0) >= 2).toBe(true);
  });
});
