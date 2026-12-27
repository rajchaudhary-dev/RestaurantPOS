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

describe("RLS menu edits (owner allowed, manager/cashier/waiter denied, order_lines snapshot preserved)", () => {
  let adminClient: SupabaseClient;
  let ownerClient: SupabaseClient;
  let managerClient: SupabaseClient;
  let cashierClient: SupabaseClient;
  let waiterClient: SupabaseClient;

  let ownerId = "";
  const userIds: string[] = [];

  const tenantId = crypto.randomUUID();
  const outletId = crypto.randomUUID();
  const categoryId = crypto.randomUUID();
  const itemId = crypto.randomUUID();
  const variantId = crypto.randomUUID();
  const groupId = crypto.randomUUID();
  const modifierId = crypto.randomUUID();
  let orderId = "";

  async function createStaffClient(
    url: string,
    anonKey: string,
    email: string,
    password: string,
    role: "owner" | "manager" | "cashier" | "waiter"
  ): Promise<{ id: string; client: SupabaseClient }> {
    const res = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (res.error || !res.data.user) throw res.error ?? new Error(role);
    const id = res.data.user.id;
    userIds.push(id);

    await adminClient.from("tenant_members").insert({
      tenant_id: tenantId,
      user_id: id,
      role,
      outlet_id: role === "owner" ? null : outletId,
    });

    const client = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const signIn = await client.auth.signInWithPassword({ email, password });
    if (signIn.error || !signIn.data.session) {
      throw new Error(
        `signInWithPassword failed (${signIn.error?.status ?? "no-session"}): ${signIn.error?.message ?? "missing session"}`
      );
    }
    return { id, client };
  }

  beforeAll(async () => {
    const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
    const anonKey = requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
    const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");

    adminClient = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    await adminClient.from("tenants").insert({ id: tenantId, name: "Menu Edit Tenant" });
    await adminClient.from("outlets").insert({ id: outletId, tenant_id: tenantId, name: "Main" });

    const suffix = Date.now();
    const pw = `TestPass!${suffix}`;
    const [owner, manager, cashier, waiter] = await Promise.all([
      createStaffClient(url, anonKey, `me-owner-${suffix}@example.com`, pw, "owner"),
      createStaffClient(url, anonKey, `me-mgr-${suffix}@example.com`, pw, "manager"),
      createStaffClient(url, anonKey, `me-cash-${suffix}@example.com`, pw, "cashier"),
      createStaffClient(url, anonKey, `me-wait-${suffix}@example.com`, pw, "waiter"),
    ]);
    ownerId = owner.id;
    ownerClient = owner.client;
    managerClient = manager.client;
    cashierClient = cashier.client;
    waiterClient = waiter.client;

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
      name: "Paneer Curry",
      base_price_paise: 20000,
      gst_rate_bps: 500,
      is_veg: true,
      is_available: true,
    });
    await adminClient.from("menu_variants").insert({
      id: variantId,
      tenant_id: tenantId,
      item_id: itemId,
      name: "Full",
      price_paise: 25000,
      sort_order: 1,
    });
    await adminClient.from("modifier_groups").insert({
      id: groupId,
      tenant_id: tenantId,
      name: "Add-ons",
      min_select: 0,
      max_select: 2,
    });
    await adminClient.from("modifiers").insert({
      id: modifierId,
      tenant_id: tenantId,
      group_id: groupId,
      name: "Extra Paneer",
      price_delta_paise: 3000,
      is_available: true,
    });

    const ord = await adminClient.rpc("create_order", {
      p_actor_id: ownerId,
      p_tenant_id: tenantId,
      p_outlet_id: outletId,
      p_table_id: null,
      p_idempotency_key: "menu-edit-snap-1",
      p_request_hash: "mes-1",
      p_notes: "",
      p_lines: [
        {
          item_id: itemId,
          variant_id: variantId,
          combo_id: null,
          name_snapshot: "Paneer Curry",
          variant_name_snapshot: "Full",
          modifiers_snapshot: [
            { id: modifierId, name: "Extra Paneer", price_delta_paise: 3000 },
          ],
          unit_price_paise: 28000,
          quantity: 1,
          gst_rate_bps: 500,
          notes: "",
        },
      ],
    });
    if (ord.error) throw ord.error;
    orderId = ord.data.id;
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient.from("order_lines").delete().eq("tenant_id", tenantId);
    await adminClient.from("orders").delete().eq("tenant_id", tenantId);
    await adminClient.from("modifiers").delete().eq("tenant_id", tenantId);
    await adminClient.from("modifier_groups").delete().eq("tenant_id", tenantId);
    await adminClient.from("menu_variants").delete().eq("tenant_id", tenantId);
    await adminClient.from("menu_items").delete().eq("tenant_id", tenantId);
    await adminClient.from("menu_categories").delete().eq("tenant_id", tenantId);
    await adminClient.from("tenant_members").delete().eq("tenant_id", tenantId);
    await adminClient.from("outlets").delete().eq("tenant_id", tenantId);
    await adminClient.from("tenants").delete().eq("id", tenantId);
    await Promise.all(userIds.map((id) => adminClient.auth.admin.deleteUser(id)));
  });

  it("denies manager, cashier, and waiter from updating items, modifiers, and variants under RLS", async () => {
    for (const client of [managerClient, cashierClient, waiterClient]) {
      const iRes = await client
        .from("menu_items")
        .update({ base_price_paise: 99900 })
        .eq("id", itemId)
        .select();
      expect(iRes.data ?? []).toHaveLength(0);

      const mRes = await client
        .from("modifiers")
        .update({ price_delta_paise: 9900 })
        .eq("id", modifierId)
        .select();
      expect(mRes.data ?? []).toHaveLength(0);

      const vRes = await client
        .from("menu_variants")
        .update({ price_paise: 99900 })
        .eq("id", variantId)
        .select();
      expect(vRes.data ?? []).toHaveLength(0);
    }
  });

  it("allows owner to update item, modifier, and variant prices/availability while preserving old order line snapshots", async () => {
    const iUp = await ownerClient
      .from("menu_items")
      .update({ name: "Paneer Masala", base_price_paise: 30000, is_available: false })
      .eq("id", itemId)
      .select()
      .single();
    expect(iUp.error).toBeNull();
    expect(iUp.data?.name).toBe("Paneer Masala");
    expect(iUp.data?.base_price_paise).toBe(30000);
    expect(iUp.data?.is_available).toBe(false);

    const mUp = await ownerClient
      .from("modifiers")
      .update({ name: "Double Paneer", price_delta_paise: 5000, is_available: false })
      .eq("id", modifierId)
      .select()
      .single();
    expect(mUp.error).toBeNull();
    expect(mUp.data?.name).toBe("Double Paneer");
    expect(mUp.data?.price_delta_paise).toBe(5000);
    expect(mUp.data?.is_available).toBe(false);

    const vUp = await ownerClient
      .from("menu_variants")
      .update({ price_paise: 35000 })
      .eq("id", variantId)
      .select()
      .single();
    expect(vUp.error).toBeNull();
    expect(vUp.data?.price_paise).toBe(35000);

    // Existing order line keeps its original snapshotted price & name
    const { data: lines, error: lineErr } = await adminClient
      .from("order_lines")
      .select("name_snapshot, unit_price_paise, modifiers_snapshot")
      .eq("order_id", orderId);
    expect(lineErr).toBeNull();
    expect(lines).toHaveLength(1);
    expect(lines![0]!.name_snapshot).toBe("Paneer Curry");
    expect(lines![0]!.unit_price_paise).toBe(28000);
  });
});
