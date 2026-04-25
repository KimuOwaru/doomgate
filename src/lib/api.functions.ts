import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sb } from "./sb";
import { getSessionUserId } from "./session";

// External Roblox-linked Supabase project (read+write balances)
const ROBLOX_SB_URL = "https://arwricmiwnrwwoflypml.supabase.co";
const ROBLOX_SB_KEY = "sb_publishable_tg4gM737pa-KVlxeK1LXKg_LxpvMQr9";

async function patchRoblox(table: "users" | "banks", column: "user" | "bank", value: string, money: number): Promise<void> {
  if (!value) return;
  try {
    const url = `${ROBLOX_SB_URL}/rest/v1/${table}?${column}=eq.${encodeURIComponent(value)}`;
    await fetch(url, {
      method: "PATCH",
      headers: {
        apikey: ROBLOX_SB_KEY,
        Authorization: `Bearer ${ROBLOX_SB_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ money }),
    });
  } catch {
    // best-effort sync
  }
}

async function setRobloxBalance(robloxUsername: string, money: number): Promise<void> {
  return patchRoblox("users", "user", robloxUsername, money);
}

// Read `money` from the external Roblox banks table
async function fetchRobloxBankMoney(bankName: string): Promise<number | null> {
  if (!bankName) return null;
  try {
    const url = `${ROBLOX_SB_URL}/rest/v1/banks?bank=eq.${encodeURIComponent(bankName)}&select=money&limit=1`;
    const res = await fetch(url, {
      headers: { apikey: ROBLOX_SB_KEY, Authorization: `Bearer ${ROBLOX_SB_KEY}` },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ money: number | string }>;
    if (!rows?.length) return null;
    const v = Number(rows[0].money);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

// Pull the corporate balance FROM the Roblox banks table INTO profiles.credits.
// For corporate accounts, the source of truth is the external `banks.money`.
async function pullCorporateBalance(userId: string): Promise<number | null> {
  const { data } = await sb.from("profiles").select("account_type, roblox_bank, credits").eq("id", userId).maybeSingle();
  if (!data || data.account_type !== "corporate" || !data.roblox_bank) return null;
  const money = await fetchRobloxBankMoney(data.roblox_bank);
  if (money === null) return null;
  if (Number(data.credits ?? 0) !== money) {
    await sb.from("profiles").update({ credits: money }).eq("id", userId);
  }
  return money;
}

// Push: personal accounts mirror credits -> Roblox `users.money`.
// Corporate accounts pull money <- Roblox `banks.money` (source of truth).
async function syncRobloxFor(userId: string): Promise<void> {
  const { data } = await sb.from("profiles").select("roblox_username, roblox_bank, account_type, credits").eq("id", userId).maybeSingle();
  if (!data) return;
  if (data.account_type === "personal" && data.roblox_username) {
    await setRobloxBalance(data.roblox_username, Number(data.credits ?? 0));
  } else if (data.account_type === "corporate" && data.roblox_bank) {
    await pullCorporateBalance(userId);
  }
}

async function requireUser() {
  const id = getSessionUserId();
  if (!id) throw new Error("Não autenticado");
  return id;
}
async function requireAdmin() {
  const id = await requireUser();
  const { data } = await sb.from("user_roles").select("role").eq("user_id", id);
  if (!data?.some((r: { role: string }) => r.role === "admin")) throw new Error("Acesso negado");
  return id;
}
async function canManageCategory(userId: string, categoryId: string | null) {
  const { data: roles } = await sb.from("user_roles").select("role").eq("user_id", userId);
  if (roles?.some((r: { role: string }) => r.role === "admin")) return true;
  if (!categoryId) return false;
  const { data } = await sb.rpc("manage_categories_for", { _user_id: userId });
  return Array.isArray(data) && (data as string[]).includes(categoryId);
}

// ========== SITE SETTINGS ==========
export const getSiteSettings = createServerFn({ method: "GET" }).handler(async () => {
  const { data } = await sb.from("site_settings").select("*").eq("id", 1).maybeSingle();
  return data ?? { id: 1, site_name: "Anything", logo_url: null };
});
export const updateSiteSettings = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      site_name: z.string().trim().min(1).max(64),
      logo_url: z.string().url().nullable().optional(),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    await sb.from("site_settings").update({
      site_name: data.site_name,
      logo_url: data.logo_url ?? null,
      updated_at: new Date().toISOString(),
    }).eq("id", 1);
    return { ok: true };
  });

// ========== CATEGORIES ==========
export const listCategories = createServerFn({ method: "GET" }).handler(async () => {
  const { data } = await sb.from("categories").select("*").order("name");
  return (data ?? []) as Array<{ id: string; name: string; is_default: boolean }>;
});
export const createCategory = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ name: z.string().trim().min(1).max(64), is_default: z.boolean().optional() }).parse(input)
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const { data: row, error } = await sb.from("categories").insert({
      name: data.name, is_default: data.is_default ?? false,
    }).select().single();
    if (error) throw new Error(error.message);
    return row;
  });
export const deleteCategory = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    await requireAdmin();
    await sb.from("categories").delete().eq("id", data.id);
    return { ok: true };
  });

// ========== PRODUCTS ==========
const ProductSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).nullable().optional(),
  price: z.coerce.number().min(0),
  category_id: z.string().uuid().nullable().optional(),
  image_url: z.string().url().nullable().optional(),
  image_size: z.enum(["small", "medium", "large"]).default("medium"),
  stock_enabled: z.boolean().default(false),
  stock: z.coerce.number().int().min(0).nullable().optional(),
  expiry_days: z.coerce.number().int().min(0).nullable().optional(),
});

export const listProducts = createServerFn({ method: "GET" }).handler(async () => {
  const userId = await requireUser();
  const { data: roles } = await sb.from("user_roles").select("role").eq("user_id", userId);
  const isAdmin = roles?.some((r: { role: string }) => r.role === "admin");
  let query = sb.from("products").select("*, categories(name)").order("created_at", { ascending: false });
  if (!isAdmin) {
    const { data: allowed } = await sb.rpc("allowed_categories_for", { _user_id: userId });
    const ids = (allowed as string[]) ?? [];
    if (ids.length === 0) return [];
    query = query.in("category_id", ids);
  }
  const { data } = await query;
  return data ?? [];
});

export const upsertProduct = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => ProductSchema.parse(input))
  .handler(async ({ data }) => {
    const userId = await requireUser();
    if (!(await canManageCategory(userId, data.category_id ?? null))) {
      throw new Error("Sem permissão para criar produtos nessa categoria");
    }
    const payload = {
      name: data.name,
      description: data.description ?? null,
      price: data.price,
      category_id: data.category_id ?? null,
      image_url: data.image_url ?? null,
      image_size: data.image_size,
      stock_enabled: data.stock_enabled,
      stock: data.stock_enabled ? (data.stock ?? 0) : null,
      expiry_days: data.expiry_days && data.expiry_days > 0 ? data.expiry_days : null,
      updated_at: new Date().toISOString(),
    };
    if (data.id) {
      const { data: row, error } = await sb.from("products").update(payload).eq("id", data.id).select().single();
      if (error) throw new Error(error.message);
      return row;
    }
    const { data: row, error } = await sb.from("products").insert(payload).select().single();
    if (error) throw new Error(error.message);
    return row;
  });

export const deleteProduct = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    await requireAdmin();
    await sb.from("products").delete().eq("id", data.id);
    return { ok: true };
  });

// ========== INVENTORY / PURCHASE ==========
export const purchase = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ product_id: z.string().uuid(), quantity: z.coerce.number().int().min(1).max(999) }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const { data: result, error } = await sb.rpc("purchase_product", {
      _user_id: userId, _product_id: data.product_id, _quantity: data.quantity,
    });
    if (error) throw new Error(error.message);
    return result;
  });

export const listInventory = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ user_id: z.string().uuid().optional() }).parse(input))
  .handler(async ({ data }) => {
    const userId = await requireUser();
    let target = userId;
    if (data.user_id && data.user_id !== userId) {
      const { data: roles } = await sb.from("user_roles").select("role").eq("user_id", userId);
      if (!roles?.some((r: { role: string }) => r.role === "admin")) throw new Error("Acesso negado");
      target = data.user_id;
    }
    await sb.rpc("expire_old_stacks");
    const { data: inv } = await sb.from("inventory")
      .select("id, product_id, quantity, expires_at, created_at, products(name, image_url, image_size, expiry_days)")
      .eq("user_id", target)
      .order("created_at", { ascending: false });
    return inv ?? [];
  });

export const adminAdjustInventory = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      user_id: z.string().uuid(),
      product_id: z.string().uuid(),
      delta: z.coerce.number().int().refine((n) => n !== 0, "Quantidade não pode ser 0"),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const { error } = await sb.rpc("adjust_inventory", {
      _user: data.user_id, _product: data.product_id, _delta: data.delta,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ========== USERS / PERMISSIONS ==========
export const listUsers = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ search: z.string().max(64).optional() }).parse(input))
  .handler(async ({ data }) => {
    await requireAdmin();
    let q = sb.from("profiles").select("id, username, display_name, credits, account_type, roblox_username, roblox_bank, created_at")
      .order("created_at", { ascending: false }).limit(200);
    if (data.search?.trim()) q = q.ilike("username", `%${data.search.trim()}%`);
    const { data: rows } = await q;
    const list = (rows ?? []) as Array<{ id: string; username: string; display_name: string | null; credits: number; account_type: string; roblox_username: string | null; roblox_bank: string | null; created_at: string }>;
    // Refresh corporate balances from external banks table so admin sees source of truth
    await Promise.all(
      list
        .filter((u) => u.account_type === "corporate" && u.roblox_bank)
        .map(async (u) => {
          const m = await fetchRobloxBankMoney(u.roblox_bank as string);
          if (m !== null && Number(u.credits) !== m) {
            await sb.from("profiles").update({ credits: m }).eq("id", u.id);
            u.credits = m;
          }
        })
    );
    return list;
  });

export const setUserRole = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ user_id: z.string().uuid(), role: z.enum(["admin", "user"]), grant: z.boolean() }).parse(input)
  )
  .handler(async ({ data }) => {
    const adminId = await requireAdmin();
    // Only the original 'admin' username can grant admin to others
    const { data: actor } = await sb.from("profiles").select("username").eq("id", adminId).single();
    if (data.role === "admin" && actor?.username !== "admin") {
      throw new Error("Somente o administrador oficial pode conceder admin");
    }
    if (data.grant) {
      await sb.from("user_roles").upsert({ user_id: data.user_id, role: data.role });
    } else {
      await sb.from("user_roles").delete().eq("user_id", data.user_id).eq("role", data.role);
    }
    return { ok: true };
  });

export const adminAdjustCredits = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ user_id: z.string().uuid(), delta: z.coerce.number() }).parse(input)
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const { data: u } = await sb.from("profiles").select("credits").eq("id", data.user_id).single();
    const next = Number(u?.credits ?? 0) + data.delta;
    await sb.from("profiles").update({ credits: next }).eq("id", data.user_id);
    await syncRobloxFor(data.user_id);
    return { ok: true, credits: next };
  });

export const adminCreateUser = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      username: z.string().trim().min(3).max(32).regex(/^[a-zA-Z0-9_]+$/, "Apenas letras, números e _"),
      password: z.string().min(4).max(200),
      account_type: z.enum(["personal", "corporate"]).default("personal"),
      roblox_username: z.string().trim().max(64).optional().nullable(),
      roblox_bank: z.string().trim().max(64).optional().nullable(),
      credits: z.coerce.number().min(0).default(0),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const { data: id, error } = await sb.rpc("admin_create_profile", {
      _username: data.username,
      _password: data.password,
      _account_type: data.account_type,
      _roblox_username: data.roblox_username || null,
      _roblox_bank: data.roblox_bank || null,
      _credits: data.credits,
    });
    if (error || !id) throw new Error(error?.message || "Erro ao criar usuário");
    if (data.account_type === "personal" && data.roblox_username && data.credits > 0) {
      await setRobloxBalance(data.roblox_username, data.credits);
    } else if (data.account_type === "corporate" && data.roblox_bank) {
      // Corporate balance is sourced from external banks table — pull it now.
      await pullCorporateBalance(id as string);
    }
    return { ok: true, id };
  });

export const adminUpdateUser = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      user_id: z.string().uuid(),
      account_type: z.enum(["personal", "corporate"]).optional(),
      roblox_username: z.string().trim().max(64).nullable().optional(),
      roblox_bank: z.string().trim().max(64).nullable().optional(),
      display_name: z.string().trim().max(64).nullable().optional(),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (data.account_type !== undefined) patch.account_type = data.account_type;
    if (data.roblox_username !== undefined) patch.roblox_username = data.roblox_username || null;
    if (data.roblox_bank !== undefined) patch.roblox_bank = data.roblox_bank || null;
    if (data.display_name !== undefined) patch.display_name = data.display_name || null;
    await sb.from("profiles").update(patch).eq("id", data.user_id);
    await syncRobloxFor(data.user_id);
    return { ok: true };
  });

export const adminSetPassword = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ user_id: z.string().uuid(), password: z.string().min(4).max(200) }).parse(input)
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const { error } = await sb.rpc("admin_set_password", { _user_id: data.user_id, _new_password: data.password });
    if (error) throw new Error(error.message);
    return { ok: true };
  });


// ========== USER GROUPS (permissions bundles) ==========
export const listUserGroups = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  const { data } = await sb.from("user_groups").select("*").order("name");
  return data ?? [];
});
export const upsertUserGroup = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      id: z.string().uuid().optional(),
      name: z.string().trim().min(1).max(64),
      allowed_category_ids: z.array(z.string().uuid()).default([]),
      manage_category_ids: z.array(z.string().uuid()).default([]),
      can_chat: z.boolean().default(true),
      can_buy: z.boolean().default(true),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    if (data.id) {
      const { data: row, error } = await sb.from("user_groups").update({
        name: data.name,
        allowed_category_ids: data.allowed_category_ids,
        manage_category_ids: data.manage_category_ids,
        can_chat: data.can_chat,
        can_buy: data.can_buy,
      }).eq("id", data.id).select().single();
      if (error) throw new Error(error.message);
      return row;
    }
    const { data: row, error } = await sb.from("user_groups").insert({
      name: data.name,
      allowed_category_ids: data.allowed_category_ids,
      manage_category_ids: data.manage_category_ids,
      can_chat: data.can_chat,
      can_buy: data.can_buy,
    }).select().single();
    if (error) throw new Error(error.message);
    return row;
  });
export const deleteUserGroup = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    await requireAdmin();
    await sb.from("user_groups").delete().eq("id", data.id);
    return { ok: true };
  });
export const setUserGroupMembership = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ user_id: z.string().uuid(), group_id: z.string().uuid(), member: z.boolean() }).parse(input)
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    if (data.member) {
      await sb.from("user_group_members").upsert({ user_id: data.user_id, group_id: data.group_id });
    } else {
      await sb.from("user_group_members").delete().eq("user_id", data.user_id).eq("group_id", data.group_id);
    }
    return { ok: true };
  });
export const getUserMemberships = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ user_id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    await requireAdmin();
    const { data: rows } = await sb.from("user_group_members").select("group_id").eq("user_id", data.user_id);
    return (rows ?? []).map((r: { group_id: string }) => r.group_id);
  });

// ========== TRANSACTIONS ==========
export const sendMoney = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      to_username: z.string().trim().min(1).max(64),
      amount: z.coerce.number().positive(),
      note: z.string().max(200).optional(),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const { data: target } = await sb.from("profiles").select("id").ilike("username", data.to_username).maybeSingle();
    if (!target) throw new Error("Destinatário não encontrado");
    const { error } = await sb.rpc("transfer_money", {
      _from: userId, _to: target.id, _amount: data.amount, _note: data.note ?? null,
    });
    if (error) throw new Error(error.message);
    // Sync Roblox-linked balances after the transfer
    await Promise.all([syncRobloxFor(userId), syncRobloxFor(target.id)]);
    return { ok: true };
  });

export const sendItem = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      inventory_id: z.string().uuid(),
      to_username: z.string().trim().min(1).max(64),
      quantity: z.coerce.number().int().min(1),
      note: z.string().max(200).optional(),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const { data: src } = await sb.from("inventory").select("user_id").eq("id", data.inventory_id).maybeSingle();
    if (!src || src.user_id !== userId) throw new Error("Stack não pertence a você");
    const { data: target } = await sb.from("profiles").select("id").ilike("username", data.to_username).maybeSingle();
    if (!target) throw new Error("Destinatário não encontrado");
    const { error } = await sb.rpc("transfer_item", {
      _inventory_id: data.inventory_id, _to: target.id,
      _quantity: data.quantity, _note: data.note ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listTransactions = createServerFn({ method: "GET" }).handler(async () => {
  const userId = await requireUser();
  const { data } = await sb.from("transactions")
    .select("*, from_user_profile:profiles!transactions_from_user_fkey(username), to_user_profile:profiles!transactions_to_user_fkey(username), products(name)")
    .or(`from_user.eq.${userId},to_user.eq.${userId}`)
    .order("created_at", { ascending: false }).limit(200);
  return data ?? [];
});

// ========== SALARIES ==========
export const listSalaries = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  const { data } = await sb.from("salaries").select("*, profiles(username)").order("created_at", { ascending: false });
  return data ?? [];
});
export const upsertSalary = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      id: z.string().uuid().optional(),
      user_id: z.string().uuid(),
      amount: z.coerce.number().positive(),
      interval_days: z.coerce.number().int().min(1),
      active: z.boolean().default(true),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    if (data.id) {
      await sb.from("salaries").update({
        amount: data.amount, interval_days: data.interval_days, active: data.active,
      }).eq("id", data.id);
    } else {
      await sb.from("salaries").insert({
        user_id: data.user_id, amount: data.amount, interval_days: data.interval_days, active: data.active,
      });
    }
    return { ok: true };
  });
export const deleteSalary = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    await requireAdmin();
    await sb.from("salaries").delete().eq("id", data.id);
    return { ok: true };
  });

// ========== FRIENDSHIPS ==========
export const sendFriendRequest = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ username: z.string().trim().min(1) }).parse(input))
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const { data: target } = await sb.from("profiles").select("id").ilike("username", data.username).maybeSingle();
    if (!target) throw new Error("Usuário não encontrado");
    if (target.id === userId) throw new Error("Você não pode adicionar a si mesmo");
    const { error } = await sb.from("friendships").upsert({
      requester_id: userId, addressee_id: target.id, status: "pending",
    }, { onConflict: "requester_id,addressee_id" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
export const respondFriendRequest = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), accept: z.boolean() }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const { data: row } = await sb.from("friendships").select("*").eq("id", data.id).maybeSingle();
    if (!row || row.addressee_id !== userId) throw new Error("Pedido inválido");
    await sb.from("friendships").update({ status: data.accept ? "accepted" : "declined" }).eq("id", data.id);
    return { ok: true };
  });
export const listFriends = createServerFn({ method: "GET" }).handler(async () => {
  const userId = await requireUser();
  const { data } = await sb.from("friendships")
    .select("id, status, requester_id, addressee_id, requester:profiles!friendships_requester_id_fkey(username, display_name, avatar_url), addressee:profiles!friendships_addressee_id_fkey(username, display_name, avatar_url)")
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
    .order("created_at", { ascending: false });
  return data ?? [];
});

// ========== CHAT GROUPS ==========
export const createGroup = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ name: z.string().trim().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const { data: g, error } = await sb.from("chat_groups").insert({
      name: data.name, owner_id: userId,
    }).select().single();
    if (error) throw new Error(error.message);
    await sb.from("group_members").insert({ group_id: g.id, user_id: userId });
    return g;
  });

export const inviteToGroup = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ group_id: z.string().uuid(), username: z.string().trim().min(1) }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const { data: target } = await sb.from("profiles").select("id").ilike("username", data.username).maybeSingle();
    if (!target) throw new Error("Usuário não encontrado");
    const { data: member } = await sb.from("group_members").select("group_id")
      .eq("group_id", data.group_id).eq("user_id", userId).maybeSingle();
    if (!member) throw new Error("Você não pertence a esse grupo");
    const { error } = await sb.from("group_invites").upsert({
      group_id: data.group_id, invited_user: target.id, invited_by: userId, status: "pending",
    }, { onConflict: "group_id,invited_user" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const respondGroupInvite = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), accept: z.boolean() }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const { data: inv } = await sb.from("group_invites").select("*").eq("id", data.id).maybeSingle();
    if (!inv || inv.invited_user !== userId) throw new Error("Convite inválido");
    await sb.from("group_invites").update({ status: data.accept ? "accepted" : "declined" }).eq("id", data.id);
    if (data.accept) {
      await sb.from("group_members").upsert({ group_id: inv.group_id, user_id: userId });
    }
    return { ok: true };
  });

export const listGroups = createServerFn({ method: "GET" }).handler(async () => {
  const userId = await requireUser();
  const { data: memberships } = await sb.from("group_members").select("group_id").eq("user_id", userId);
  const ids = (memberships ?? []).map((r: { group_id: string }) => r.group_id);
  if (ids.length === 0) return [];
  const { data } = await sb.from("chat_groups").select("*").in("id", ids).order("created_at", { ascending: false });
  return data ?? [];
});

export const listInvites = createServerFn({ method: "GET" }).handler(async () => {
  const userId = await requireUser();
  const { data } = await sb.from("group_invites")
    .select("id, group_id, status, chat_groups(name), inviter:profiles!group_invites_invited_by_fkey(username)")
    .eq("invited_user", userId).eq("status", "pending");
  return data ?? [];
});

// ========== MESSAGES ==========
export const sendMessage = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      recipient_username: z.string().optional().nullable(),
      group_id: z.string().uuid().optional().nullable(),
      body: z.string().max(2000).optional().nullable(),
      image_url: z.string().url().optional().nullable(),
    }).refine((d) => !!d.body || !!d.image_url, "Mensagem vazia")
      .refine((d) => !!d.recipient_username !== !!d.group_id, "Escolha um destinatário OU um grupo")
      .parse(input)
  )
  .handler(async ({ data }) => {
    const userId = await requireUser();
    let recipient_id: string | null = null;
    if (data.recipient_username) {
      const { data: r } = await sb.from("profiles").select("id").ilike("username", data.recipient_username).maybeSingle();
      if (!r) throw new Error("Destinatário não encontrado");
      recipient_id = r.id;
      // Require accepted friendship
      const { data: f } = await sb.from("friendships").select("status")
        .or(`and(requester_id.eq.${userId},addressee_id.eq.${recipient_id}),and(requester_id.eq.${recipient_id},addressee_id.eq.${userId})`)
        .eq("status", "accepted").maybeSingle();
      if (!f) throw new Error("Vocês não são amigos ainda");
    } else if (data.group_id) {
      const { data: m } = await sb.from("group_members").select("group_id, muted")
        .eq("group_id", data.group_id).eq("user_id", userId).maybeSingle();
      if (!m) throw new Error("Você não pertence a esse grupo");
      if (m.muted) throw new Error("Você está silenciado neste grupo");
    }
    const { error } = await sb.from("messages").insert({
      sender_id: userId, recipient_id, group_id: data.group_id ?? null,
      body: data.body ?? null, image_url: data.image_url ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listMessages = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      with_username: z.string().optional().nullable(),
      group_id: z.string().uuid().optional().nullable(),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = await requireUser();
    if (data.group_id) {
      const { data: m } = await sb.from("group_members").select("group_id")
        .eq("group_id", data.group_id).eq("user_id", userId).maybeSingle();
      if (!m) throw new Error("Não pertence");
      const { data: rows } = await sb.from("messages")
        .select("id, body, image_url, created_at, sender_id, profiles:sender_id(username)")
        .eq("group_id", data.group_id).order("created_at", { ascending: true }).limit(200);
      return rows ?? [];
    }
    if (data.with_username) {
      const { data: other } = await sb.from("profiles").select("id").ilike("username", data.with_username).maybeSingle();
      if (!other) return [];
      const { data: rows } = await sb.from("messages")
        .select("id, body, image_url, created_at, sender_id, profiles:sender_id(username)")
        .or(`and(sender_id.eq.${userId},recipient_id.eq.${other.id}),and(sender_id.eq.${other.id},recipient_id.eq.${userId})`)
        .order("created_at", { ascending: true }).limit(200);
      return rows ?? [];
    }
    return [];
  });
