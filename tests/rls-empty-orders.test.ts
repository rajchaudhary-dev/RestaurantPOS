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

describe("RLS & RPC empty order auto-void on remove_order_line (0018)", () => {
  let adminClient: SupabaseClient;
  let waiterId = "";
  let ownerId = "";
  const userIds: string[] = [];

  const tenantId = crypto.randomUUID();
  const outletId = crypto.randomUUID();
  const categoryId = crypto.randomUUID();
  const itemId = crypto.randomUUID();
  const table1Id = crypto.randomUUID();
  const table2Id = crypto.randomUUID();

  beforeAll(async () => {
    const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
    const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");

    adminClient = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = Date.now();
    const password = `TestPass!${suffix}`;
    const createUser = async (tag: string) => {
      const email = `eo-${tag}-${suffix}@example.com`;
      const res = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (res.error || !res.data.user) throw res.error ?? new Error(tag);
      userIds.push(res.data.user.id);
      return res.data.user.id;
    };

    [ownerId, waiterId] = await Promise.all([createUser("owner"), createUser("waiter")]);

    await adminClient.from("tenants").insert({ id: tenantId, name: "Empty Order Tenant" });
    await adminClient.from("outlets").insert({ id: outletId, tenant_id: tenantId, name: "Outlet 1" });
    await adminClient.from("tenant_members").insert([
      { tenant_id: tenantId, user_id: ownerId, role: "owner", outlet_id: null },
      { tenant_id: tenantId, user_id: waiterId, role: "waiter", outlet_id: outletId },
    ]);
    await adminClient.from("menu_categories").insert({
      id: categoryId,
      tenant_id: tenantId,
      name: "Mains",
      sort_order: 1,
    });
    await adminClient.from("menu_items").insert({
      id: itemId,
      tenant_id: tenantId,
      category_id: categoryId,
      name: "Burger",
      base_price_paise: 22000,
      gst_rate_bps: 500,
      is_veg: false,
      is_available: true,
    });
    await adminClient.from("floor_tables").insert([
      { id: table1Id, tenant_id: tenantId, outlet_id: outletId, name: "T1", capacity: 4 },
      { id: table2Id, tenant_id: tenantId, outlet_id: outletId, name: "T2", capacity: 4 },
    ]);
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient.from("audit_logs").delete().eq("tenant_id", tenantId);
    await adminClient.from("kot_lines").delete().eq("tenant_id", tenantId);
    await adminClient.from("kots").delete().eq("tenant_id", tenantId);
    await adminClient.from("kot_batches").delete().eq("tenant_id", tenantId);
    await adminClient.from("order_lines").delete().eq("tenant_id", tenantId);
    await adminClient.from("orders").delete().eq("tenant_id", tenantId);
    await adminClient.from("floor_tables").delete().eq("tenant_id", tenantId);
    await adminClient.from("menu_items").delete().eq("tenant_id", tenantId);
    await adminClient.from("menu_categories").delete().eq("tenant_id", tenantId);
    await adminClient.from("tenant_members").delete().eq("tenant_id", tenantId);
    await adminClient.from("outlets").delete().eq("tenant_id", tenantId);
    await adminClient.from("tenants").delete().eq("id", tenantId);
    for (const uid of userIds) {
      await adminClient.auth.admin.deleteUser(uid);
    }
  });

  it("auto-voids order, frees table, and writes audit_log when waiter removes last unsent line", async () => {
    const { data: created, error: createErr } = await adminClient.rpc("create_order", {
      p_actor_id: waiterId,
      p_tenant_id: tenantId,
      p_outlet_id: outletId,
      p_table_id: table1Id,
      p_idempotency_key: `eo-1-${Date.now()}`,
      p_request_hash: "hash-1",
      p_notes: "",
      p_lines: [
        {
          item_id: itemId,
          variant_id: null,
          combo_id: null,
          name_snapshot: "Burger",
          variant_name_snapshot: null,
          modifiers_snapshot: [],
          combo_components_snapshot: [],
          unit_price_paise: 22000,
          quantity: 1,
          gst_rate_bps: 500,
          notes: "",
        },
      ],
    });
    expect(createErr).toBeNull();
    const orderId = (created as { id: string }).id;

    const { data: lines } = await adminClient
      .from("order_lines")
      .select("id")
      .eq("order_id", orderId);
    expect(lines).toHaveLength(1);

    const { error: rmErr } = await adminClient.rpc("remove_order_line", {
      p_actor_id: waiterId,
      p_tenant_id: tenantId,
      p_outlet_id: outletId,
      p_order_id: orderId,
      p_line_id: lines![0]!.id,
    });
    expect(rmErr).toBeNull();

    const [{ data: ord }, { data: tbl }, { data: logs }] = await Promise.all([
      adminClient.from("orders").select("status").eq("id", orderId).single(),
      adminClient.from("floor_tables").select("status").eq("id", table1Id).single(),
      adminClient
        .from("audit_logs")
        .select("action, actor_role, entity_id")
        .eq("entity_id", orderId)
        .eq("action", "void_order"),
    ]);

    expect(ord?.status).toBe("voided");
    expect(tbl?.status).toBe("available");
    expect(logs).toHaveLength(1);
    expect(logs![0]!.actor_role).toBe("waiter");
  });

  it("keeps order open when a KOT already exists for the order", async () => {
    const { data: created } = await adminClient.rpc("create_order", {
      p_actor_id: waiterId,
      p_tenant_id: tenantId,
      p_outlet_id: outletId,
      p_table_id: table2Id,
      p_idempotency_key: `eo-2-${Date.now()}`,
      p_request_hash: "hash-2",
      p_notes: "",
      p_lines: [
        {
          item_id: itemId,
          variant_id: null,
          combo_id: null,
          name_snapshot: "Burger",
          variant_name_snapshot: null,
          modifiers_snapshot: [],
          combo_components_snapshot: [],
          unit_price_paise: 22000,
          quantity: 1,
          gst_rate_bps: 500,
          notes: "",
        },
      ],
    });
    const orderId = (created as { id: string }).id;

    // Send first line to kitchen
    const { error: kotErr } = await adminClient.rpc("send_to_kitchen", {
      p_actor_id: waiterId,
      p_tenant_id: tenantId,
      p_outlet_id: outletId,
      p_order_id: orderId,
      p_idempotency_key: `eo-kot-${Date.now()}`,
      p_request_hash: "hash-kot",
      p_line_stations: [],
    });
    expect(kotErr).toBeNull();

    // Add an unsent line, then remove it
    const { data: addedLine } = await adminClient.rpc("add_order_line", {
      p_actor_id: waiterId,
      p_tenant_id: tenantId,
      p_outlet_id: outletId,
      p_order_id: orderId,
      p_line: {
        item_id: itemId,
        variant_id: null,
        combo_id: null,
        name_snapshot: "Burger",
        variant_name_snapshot: null,
        modifiers_snapshot: [],
        combo_components_snapshot: [],
        unit_price_paise: 22000,
        quantity: 1,
        gst_rate_bps: 500,
        notes: "",
      },
    });

    const { error: rmErr } = await adminClient.rpc("remove_order_line", {
      p_actor_id: waiterId,
      p_tenant_id: tenantId,
      p_outlet_id: outletId,
      p_order_id: orderId,
      p_line_id: (addedLine as { id: string }).id,
    });
    expect(rmErr).toBeNull();

    const { data: ord } = await adminClient
      .from("orders")
      .select("status")
      .eq("id", orderId)
      .single();
    expect(ord?.status).toBe("open");

    // Waiter still cannot void directly via void_order_or_bill
    const { error: voidErr } = await adminClient.rpc("void_order_or_bill", {
      p_actor_id: waiterId,
      p_tenant_id: tenantId,
      p_outlet_id: outletId,
      p_order_id: orderId,
      p_reason: "Attempt",
    });
    expect(voidErr).toBeTruthy();
  });
});
