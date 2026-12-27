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

describe("RLS & RPC KOT creation, sequential numbers, combo split, and unsent-lines bill guard", () => {
  let adminClient: SupabaseClient;
  let ownerAClient: SupabaseClient;

  let ownerAId = "";
  const userIds: string[] = [];

  const tenantAId = crypto.randomUUID();
  const outletA1Id = crypto.randomUUID();
  const outletA2Id = crypto.randomUUID();
  const catAId = crypto.randomUUID();
  const itemPizzaId = crypto.randomUUID();
  const itemCokeId = crypto.randomUUID();
  const comboId = crypto.randomUUID();
  let barStationId = "";
  let otherOutletStationId = "";

  beforeAll(async () => {
    const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
    const anonKey = requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
    const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");

    adminClient = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = Date.now();
    const password = `TestPass!${suffix}`;
    const email = `kot2-${suffix}@example.com`;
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

    await adminClient.from("tenants").insert({ id: tenantAId, name: "KOT Tenant" });
    await adminClient.from("outlets").insert([
      { id: outletA1Id, tenant_id: tenantAId, name: "Outlet A1" },
      { id: outletA2Id, tenant_id: tenantAId, name: "Outlet A2" },
    ]);
    await adminClient.from("tenant_members").insert({
      tenant_id: tenantAId,
      user_id: ownerAId,
      role: "owner",
      outlet_id: null,
    });

    const bar = await adminClient.rpc("create_kitchen_station", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_name: "Bar",
    });
    barStationId = bar.data.id;

    const otherSt = await adminClient.rpc("create_kitchen_station", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA2Id,
      p_name: "Other Bar",
    });
    otherOutletStationId = otherSt.data.id;

    await adminClient.from("menu_categories").insert({
      id: catAId,
      tenant_id: tenantAId,
      name: "Menu",
      sort_order: 1,
    });
    await adminClient.from("menu_items").insert([
      {
        id: itemPizzaId,
        tenant_id: tenantAId,
        category_id: catAId,
        name: "Pizza",
        base_price_paise: 25000,
        gst_rate_bps: 500,
        is_veg: true,
      },
      {
        id: itemCokeId,
        tenant_id: tenantAId,
        category_id: catAId,
        name: "Coke",
        base_price_paise: 6000,
        gst_rate_bps: 1800,
        is_veg: true,
      },
    ]);
    await adminClient.rpc("assign_item_station", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_item_id: itemCokeId,
      p_station_id: barStationId,
    });
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient.from("kot_lines").delete().eq("tenant_id", tenantAId);
    await adminClient.from("kots").delete().eq("tenant_id", tenantAId);
    await adminClient.from("kot_batches").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlet_kot_counters").delete().eq("outlet_id", outletA1Id);
    await adminClient.from("bills").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlet_bill_counters").delete().eq("outlet_id", outletA1Id);
    await adminClient.from("order_lines").delete().eq("tenant_id", tenantAId);
    await adminClient.from("orders").delete().eq("tenant_id", tenantAId);
    await adminClient.from("item_station_assignments").delete().eq("tenant_id", tenantAId);
    await adminClient.from("kitchen_stations").delete().eq("tenant_id", tenantAId);
    await adminClient.from("menu_items").delete().eq("tenant_id", tenantAId);
    await adminClient.from("menu_categories").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenant_members").delete().eq("tenant_id", tenantAId);
    await adminClient.from("outlets").delete().eq("tenant_id", tenantAId);
    await adminClient.from("tenants").delete().eq("id", tenantAId);
    await Promise.all(userIds.map((id) => adminClient.auth.admin.deleteUser(id)));
  });

  it("splits combo across stations, blocks generate_bill while unsent, and handles simultaneous idempotent retries", async () => {
    const ord = await adminClient.rpc("create_order", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_table_id: null,
      p_idempotency_key: "kot-ord-1",
      p_request_hash: "kh-1",
      p_notes: "",
      p_lines: [
        {
          item_id: null,
          variant_id: null,
          combo_id: comboId,
          name_snapshot: "Pizza + Coke Combo",
          variant_name_snapshot: null,
          modifiers_snapshot: [],
          combo_components_snapshot: [
            { item_id: itemPizzaId, name: "Pizza", variant_name: null, quantity: 1 },
            { item_id: itemCokeId, name: "Coke", variant_name: null, quantity: 2 },
          ],
          unit_price_paise: 30000,
          quantity: 1,
          gst_rate_bps: 500,
          notes: "No ice",
        },
      ],
    });
    expect(ord.error).toBeNull();

    // Cannot generate bill while lines are unsent
    const earlyBill = await adminClient.rpc("generate_bill", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord.data.id,
    });
    expect(earlyBill.error).not.toBeNull();

    // Reject station from another outlet
    const { data: ol } = await adminClient
      .from("order_lines")
      .select("id")
      .eq("order_id", ord.data.id)
      .single();

    const badStation = await adminClient.rpc("send_to_kitchen", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord.data.id,
      p_idempotency_key: "bad-st",
      p_request_hash: "bh-1",
      p_line_stations: [{ order_line_id: ol!.id, station_id: otherOutletStationId }],
    });
    expect(badStation.error).not.toBeNull();

    // Simultaneous send_to_kitchen retries with same key
    const [k1, k2] = await Promise.all([
      adminClient.rpc("send_to_kitchen", {
        p_actor_id: ownerAId,
        p_tenant_id: tenantAId,
        p_outlet_id: outletA1Id,
        p_order_id: ord.data.id,
        p_idempotency_key: "send-1",
        p_request_hash: "sh-1",
        p_line_stations: [],
      }),
      adminClient.rpc("send_to_kitchen", {
        p_actor_id: ownerAId,
        p_tenant_id: tenantAId,
        p_outlet_id: outletA1Id,
        p_order_id: ord.data.id,
        p_idempotency_key: "send-1",
        p_request_hash: "sh-1",
        p_line_stations: [],
      }),
    ]);

    expect(k1.error).toBeNull();
    expect(k2.error).toBeNull();
    // Should create 2 KOTs (Main Kitchen for Pizza, Bar for Coke) with sequential numbers [1, 2]
    expect(k1.data).toHaveLength(2);
    expect(k2.data.map((x: { id: string }) => x.id).sort()).toEqual(
      k1.data.map((x: { id: string }) => x.id).sort()
    );
    expect(k1.data.map((x: { kot_number: number }) => x.kot_number).sort()).toEqual([1, 2]);

    // Now generate_bill succeeds
    const okBill = await adminClient.rpc("generate_bill", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord.data.id,
    });
    expect(okBill.error).toBeNull();
  });

  it("routes assigned regular items to their station and unassigned items to the default station", async () => {
    const ord = await adminClient.rpc("create_order", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_table_id: null,
      p_idempotency_key: "kot-ord-reg",
      p_request_hash: "kh-reg",
      p_notes: "",
      p_lines: [
        {
          item_id: itemPizzaId,
          variant_id: null,
          combo_id: null,
          name_snapshot: "Pizza",
          variant_name_snapshot: null,
          modifiers_snapshot: [],
          combo_components_snapshot: [],
          unit_price_paise: 25000,
          quantity: 1,
          gst_rate_bps: 500,
          notes: "Crispy",
        },
        {
          item_id: itemCokeId,
          variant_id: null,
          combo_id: null,
          name_snapshot: "Coke",
          variant_name_snapshot: null,
          modifiers_snapshot: [],
          combo_components_snapshot: [],
          unit_price_paise: 6000,
          quantity: 2,
          gst_rate_bps: 1800,
          notes: "",
        },
      ],
    });
    expect(ord.error).toBeNull();

    const sent = await adminClient.rpc("send_to_kitchen", {
      p_actor_id: ownerAId,
      p_tenant_id: tenantAId,
      p_outlet_id: outletA1Id,
      p_order_id: ord.data.id,
      p_idempotency_key: "send-reg",
      p_request_hash: "sr-1",
      p_line_stations: [],
    });
    expect(sent.error).toBeNull();
    expect(sent.data).toHaveLength(2);

    const barKot = sent.data.find(
      (k: { station_id: string }) => k.station_id === barStationId
    );
    const defaultKot = sent.data.find(
      (k: { station_id: string }) => k.station_id !== barStationId
    );
    expect(barKot).toBeDefined();
    expect(defaultKot).toBeDefined();

    const { data: lines } = await adminClient
      .from("kot_lines")
      .select("kot_id, name_snapshot, quantity, notes")
      .in("kot_id", [barKot.id, defaultKot.id]);

    expect(lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kot_id: barKot.id,
          name_snapshot: "Coke",
          quantity: 2,
        }),
        expect.objectContaining({
          kot_id: defaultKot.id,
          name_snapshot: "Pizza",
          quantity: 1,
          notes: "Crispy",
        }),
      ])
    );
  });
});
