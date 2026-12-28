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

describe("RLS & RPC KOT status transitions, sent-line lock, cancel_kot_line, and void KOT", () => {
  let adminClient: SupabaseClient;
  let ownerAId = "";
  let waiterA1Id = "";
  let kitchenA1Id = "";
  const userIds: string[] = [];

  const tenantAId = crypto.randomUUID();
  const outletA1Id = crypto.randomUUID();

  beforeAll(async () => {
    const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
    const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");

    adminClient = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = Date.now();
    const password = `TestPass!${suffix}`;
    const createUser = async (tag: string) => {
      const email = `ks3-${tag}-${suffix}@example.com`;
      const res = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (res.error || !res.data.user) throw res.error ?? new Error(tag);
      userIds.push(res.data.user.id);
      return res.data.user.id;
    };

    [ownerAId, waiterA1Id, kitchenA1Id] = await Promise.all([
      createUser("owner"),
      createUser("waiter"),
      createUser("kitchen"),
    ]);

    await adminClient.from("tenants").insert({ id: tenantAId, name: "KS3 Tenant" });
    await adminClient.from("outlets").insert({ id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" });
    await adminClient.from("tenant_members").insert([
      { tenant_id: tenantAId, user_id: ownerAId, role: "owner", outlet_id: null },
      { tenant_id: tenantAId, user_id: waiterA1Id, role: "waiter", outlet_id: outletA1Id },
      { tenant_id: tenantAId, user_id: kitchenA1Id, role: "kitchen", outlet_id: outletA1Id },
    ]);
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient.from("audit_logs").delete().eq("tenant_id", tenantAId);
    await adminClient.from("kot_lines").delete().eq("tenant_id", tenantAId);
    await adminClient.from("kots").delete().eq("tenant_id", tenantAId);
    await adminClient.from("kot_batches").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlet_kot_counters").delete().eq("outlet_id", outletA1Id);
    await adminClient.from("bills").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlet_bill_counters").delete().eq("outlet_id", outletA1Id);
    await adminClient.from("order_lines").delete().eq("tenant_id", tenantAId);
    await adminClient.from("orders").delete().eq("tenant_id", tenantAId);
    await adminClient.from("kitchen_stations").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenant_members").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlets").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenants").delete().eq("id", tenantAId);
    await Promise.all(userIds.map((id) => adminClient.auth.admin.deleteUser(id)));
  });

  it("enforces role-based KOT transitions and blocks transitions on cancelled KOTs", async () => {
    const ord = await adminClient.rpc("create_order", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_table_id: null,
      p_idempotency_key: "st-ord-1",
      p_request_hash: "sth-1",
      p_notes: "",
      p_lines: [
        {
          item_id: null,
          variant_id: null,
          combo_id: null,
          name_snapshot: "Pasta",
          variant_name_snapshot: null,
          modifiers_snapshot: [],
          combo_components_snapshot: [],
          unit_price_paise: 20000,
          quantity: 1,
          gst_rate_bps: 500,
          notes: "",
        },
      ],
    });
    const kots = await adminClient.rpc("send_to_kitchen", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord.data.id,
      p_idempotency_key: "st-kot-1",
      p_request_hash: "skth-1",
      p_line_stations: [],
    });
    const kotId = kots.data[0].id;

    // Waiter cannot move new -> preparing
    const waiterPrep = await adminClient.rpc("advance_kot_status", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_kot_id: kotId,
      p_next_status: "preparing",
    });
    expect(waiterPrep.error).not.toBeNull();

    // Kitchen moves new -> preparing -> ready, but cannot move ready -> served
    const kPrep = await adminClient.rpc("advance_kot_status", {
      p_actor_id: kitchenA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_kot_id: kotId,
      p_next_status: "preparing",
    });
    expect(kPrep.error).toBeNull();

    const kReady = await adminClient.rpc("advance_kot_status", {
      p_actor_id: kitchenA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_kot_id: kotId,
      p_next_status: "ready",
    });
    expect(kReady.error).toBeNull();

    const kServedDenied = await adminClient.rpc("advance_kot_status", {
      p_actor_id: kitchenA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_kot_id: kotId,
      p_next_status: "served",
    });
    expect(kServedDenied.error).not.toBeNull();

    // Waiter moves ready -> served
    const wServed = await adminClient.rpc("advance_kot_status", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_kot_id: kotId,
      p_next_status: "served",
    });
    expect(wServed.error).toBeNull();

    // Voiding order cancels its KOTs and cancelled KOTs cannot change status
    const voided = await adminClient.rpc("void_order_or_bill", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord.data.id,
      p_reason: "Void test",
    });
    expect(voided.error).toBeNull();

    const { data: kotRow } = await adminClient
      .from("kots")
      .select("status")
      .eq("id", kotId)
      .single();
    expect(kotRow?.status).toBe("cancelled");

    const afterCancel = await adminClient.rpc("advance_kot_status", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_kot_id: kotId,
      p_next_status: "preparing",
    });
    expect(afterCancel.error).not.toBeNull();
  });

  it("blocks editing/removing sent lines, allows owner cancel_kot_line only on open orders, and excludes cancelled lines from billing", async () => {
    const ord = await adminClient.rpc("create_order", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_table_id: null,
      p_idempotency_key: "cnl-ord-1",
      p_request_hash: "ch-1",
      p_notes: "",
      p_lines: [
        {
          item_id: null,
          variant_id: null,
          combo_id: null,
          name_snapshot: "Soup",
          variant_name_snapshot: null,
          modifiers_snapshot: [],
          combo_components_snapshot: [],
          unit_price_paise: 10000,
          quantity: 1,
          gst_rate_bps: 500,
          notes: "",
        },
        {
          item_id: null,
          variant_id: null,
          combo_id: null,
          name_snapshot: "Salad",
          variant_name_snapshot: null,
          modifiers_snapshot: [],
          combo_components_snapshot: [],
          unit_price_paise: 20000,
          quantity: 1,
          gst_rate_bps: 500,
          notes: "",
        },
      ],
    });
    await adminClient.rpc("send_to_kitchen", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord.data.id,
      p_idempotency_key: "cnl-kot-1",
      p_request_hash: "ckh-1",
      p_line_stations: [],
    });

    const { data: lines } = await adminClient
      .from("order_lines")
      .select("id, name_snapshot")
      .eq("order_id", ord.data.id);
    const soupId = lines!.find((l) => l.name_snapshot === "Soup")!.id;
    const saladId = lines!.find((l) => l.name_snapshot === "Salad")!.id;

    // Waiter cannot edit or remove sent line
    const editSent = await adminClient.rpc("update_order_line_qty", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord.data.id,
      p_line_id: soupId,
      p_quantity: 2,
    });
    expect(editSent.error).not.toBeNull();

    const removeSent = await adminClient.rpc("remove_order_line", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord.data.id,
      p_line_id: soupId,
    });
    expect(removeSent.error).not.toBeNull();

    // Waiter cannot cancel_kot_line
    const waiterCancel = await adminClient.rpc("cancel_kot_line", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_line_id: soupId,
      p_reason: "Wrong item",
    });
    expect(waiterCancel.error).not.toBeNull();

    // Owner cancels Soup line -> audit logged, kot_line cancelled, excluded from bill
    const ownerCancel = await adminClient.rpc("cancel_kot_line", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_line_id: soupId,
      p_reason: "Guest changed mind",
    });
    expect(ownerCancel.error).toBeNull();

    const bill = await adminClient.rpc("generate_bill", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord.data.id,
    });
    expect(bill.error).toBeNull();
    // Only Salad (20000) is billed
    expect(bill.data.subtotal_paise).toBe(20000);

    // Cannot cancel_kot_line once order is billed
    const cancelBilled = await adminClient.rpc("cancel_kot_line", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_line_id: saladId,
      p_reason: "Too late",
    });
    expect(cancelBilled.error).not.toBeNull();

    // Kitchen advances KOT to ready -> ready_at is recorded; kitchen cannot mark served, waiter can
    const { data: kots } = await adminClient
      .from("kots")
      .select("id, status")
      .eq("order_id", ord.data.id);
    const kotId = kots![0]!.id;

    await adminClient.rpc("advance_kot_status", {
      p_actor_id: kitchenA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_kot_id: kotId,
      p_next_status: "preparing",
    });

    const readyRes = await adminClient.rpc("advance_kot_status", {
      p_actor_id: kitchenA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_kot_id: kotId,
      p_next_status: "ready",
    });
    expect(readyRes.error).toBeNull();
    expect((readyRes.data as { ready_at: string | null }).ready_at).toBeTruthy();

    const kitchenServe = await adminClient.rpc("advance_kot_status", {
      p_actor_id: kitchenA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_kot_id: kotId,
      p_next_status: "served",
    });
    expect(kitchenServe.error).not.toBeNull();

    const waiterServe = await adminClient.rpc("advance_kot_status", {
      p_actor_id: waiterA1Id,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_kot_id: kotId,
      p_next_status: "served",
    });
    expect(waiterServe.error).toBeNull();
    expect((waiterServe.data as { status: string }).status).toBe("served");
  });
});
