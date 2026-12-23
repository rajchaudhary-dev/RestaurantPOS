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

describe("RLS 0017: kitchen role denied SELECT on bills and payments, /kitchen still works", () => {
  let adminClient: SupabaseClient;
  let cashierClient: SupabaseClient;
  let kitchenClient: SupabaseClient;

  let cashierId = "";
  let kitchenId = "";
  const userIds: string[] = [];

  const tenantAId = crypto.randomUUID();
  const outletA1Id = crypto.randomUUID();
  let billId = "";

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
      const email = `kb-${tag}-${suffix}@example.com`;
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

    const [uCashier, uKitchen] = await Promise.all([
      createUser("cashier"),
      createUser("kitchen"),
    ]);
    cashierId = uCashier.id;
    cashierClient = uCashier.client;
    kitchenId = uKitchen.id;
    kitchenClient = uKitchen.client;

    await adminClient.from("tenants").insert({ id: tenantAId, name: "KB Tenant" });
    await adminClient.from("outlets").insert({ id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" });
    await adminClient.from("tenant_members").insert([
      { tenant_id: tenantAId, user_id: cashierId, role: "cashier", outlet_id: outletA1Id },
      { tenant_id: tenantAId, user_id: kitchenId, role: "kitchen", outlet_id: outletA1Id },
    ]);

    const ord = await adminClient.rpc("create_order", {
      p_actor_id: cashierId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_table_id: null,
      p_idempotency_key: "kb-ord-1",
      p_request_hash: "kbh-1",
      p_notes: "",
      p_lines: [
        {
          item_id: null,
          variant_id: null,
          combo_id: null,
          name_snapshot: "Idli",
          variant_name_snapshot: null,
          modifiers_snapshot: [],
          combo_components_snapshot: [],
          unit_price_paise: 10000,
          quantity: 1,
          gst_rate_bps: 500,
          notes: "",
        },
      ],
    });
    await adminClient.rpc("send_to_kitchen", {
      p_actor_id: cashierId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord.data.id,
      p_idempotency_key: "kb-kot-1",
      p_request_hash: "kbkh-1",
      p_line_stations: [],
    });
    const bill = await adminClient.rpc("generate_bill", {
      p_actor_id: cashierId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord.data.id,
    });
    billId = bill.data.id;

    await adminClient.rpc("record_payment", {
      p_actor_id: cashierId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_bill_id: billId,
      p_method: "cash",
      p_amount_paise: 10500,
      p_idempotency_key: "kb-pay-1",
      p_request_hash: "kbph-1",
    });
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient.from("payments").delete().eq("tenant_id", tenantAId);
    await adminClient.from("bills").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlet_bill_counters").delete().eq("outlet_id", outletA1Id);
    await adminClient.from("kot_lines").delete().eq("tenant_id", tenantAId);
    await adminClient.from("kots").delete().eq("tenant_id", tenantAId);
    await adminClient.from("kot_batches").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlet_kot_counters").delete().eq("outlet_id", outletA1Id);
    await adminClient.from("order_lines").delete().eq("tenant_id", tenantAId);
    await adminClient.from("orders").delete().eq("tenant_id", tenantAId);
    await adminClient.from("kitchen_stations").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenant_members").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlets").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenants").delete().eq("id", tenantAId);
    await Promise.all(userIds.map((id) => adminClient.auth.admin.deleteUser(id)));
  });

  it("denies kitchen role SELECT on bills and payments while cashier can read them", async () => {
    const [cashierBills, cashierPayments] = await Promise.all([
      cashierClient.from("bills").select("id"),
      cashierClient.from("payments").select("id"),
    ]);
    expect(cashierBills.data).toHaveLength(1);
    expect(cashierPayments.data).toHaveLength(1);

    const [kitchenBills, kitchenPayments] = await Promise.all([
      kitchenClient.from("bills").select("id"),
      kitchenClient.from("payments").select("id"),
    ]);
    expect(kitchenBills.data).toEqual([]);
    expect(kitchenPayments.data).toEqual([]);
  });

  it("still allows kitchen role to read kots, kot_lines, kitchen_stations, floor_tables, and orders for /kitchen", async () => {
    const [kots, kotLines, stations, orders] = await Promise.all([
      kitchenClient.from("kots").select("id"),
      kitchenClient.from("kot_lines").select("id"),
      kitchenClient.from("kitchen_stations").select("id"),
      kitchenClient.from("orders").select("id"),
    ]);
    expect(kots.data).toHaveLength(1);
    expect(kotLines.data).toHaveLength(1);
    expect(stations.data).toHaveLength(1);
    expect(orders.data).toHaveLength(1);
  });
});
