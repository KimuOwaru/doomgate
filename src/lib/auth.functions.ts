import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sb } from "./sb";
import { setSessionCookie, clearSessionCookie, getSessionUserId } from "./session";
import { pullUserBalance, syncUserBalance } from "./roblox-sync";

export const login = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      username: z.string().trim().min(1).max(64),
      password: z.string().min(1).max(200),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    const { data: userId, error } = await sb.rpc("verify_login", {
      _username: data.username,
      _password: data.password,
    });
    if (error) throw new Error(error.message);
    if (!userId) throw new Error("Usuário ou senha inválidos");
    setSessionCookie(userId as string);
    return { ok: true };
  });

export const register = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      username: z.string().trim().min(3).max(32).regex(/^[a-zA-Z0-9_]+$/, "Apenas letras, números e _"),
      password: z.string().min(4).max(200),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    const { data: existing } = await sb
      .from("profiles").select("id").ilike("username", data.username).maybeSingle();
    if (existing) throw new Error("Nome de usuário já existe");
    const { data: id, error } = await sb.rpc("create_profile", {
      _username: data.username,
      _password: data.password,
    });
    if (error || !id) throw new Error(error?.message || "Erro ao criar conta");
    setSessionCookie(id as string);
    return { ok: true };
  });

export const logout = createServerFn({ method: "POST" }).handler(async () => {
  clearSessionCookie();
  return { ok: true };
});

async function fetchRobloxBalance(robloxUsername: string): Promise<number | null> {
  try {
    const url = `https://arwricmiwnrwwoflypml.supabase.co/rest/v1/users?user=eq.${encodeURIComponent(robloxUsername)}&select=money`;
    const r = await fetch(url, {
      headers: {
        apikey: "sb_publishable_tg4gM737pa-KVlxeK1LXKg_LxpvMQr9",
        Authorization: "Bearer sb_publishable_tg4gM737pa-KVlxeK1LXKg_LxpvMQr9",
      },
    });
    if (!r.ok) return null;
    const arr = await r.json();
    if (!Array.isArray(arr) || arr.length === 0) return null;
    const v = Number(arr[0]?.money);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

async function fetchRobloxBankBalance(bankName: string): Promise<number | null> {
  try {
    const url = `https://arwricmiwnrwwoflypml.supabase.co/rest/v1/banks?bank=eq.${encodeURIComponent(bankName)}&select=money`;
    const r = await fetch(url, {
      headers: {
        apikey: "sb_publishable_tg4gM737pa-KVlxeK1LXKg_LxpvMQr9",
        Authorization: "Bearer sb_publishable_tg4gM737pa-KVlxeK1LXKg_LxpvMQr9",
      },
    });
    if (!r.ok) return null;
    const arr = await r.json();
    if (!Array.isArray(arr) || arr.length === 0) return null;
    const v = Number(arr[0]?.money);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

export const me = createServerFn({ method: "GET" }).handler(async () => {
  const userId = getSessionUserId();
  if (!userId) return null;
  const { data: profile } = await sb
    .from("profiles")
    .select("id,username,display_name,avatar_url,credits,account_type,roblox_username,roblox_bank,theme")
    .eq("id", userId)
    .maybeSingle();
  if (!profile) return null;
  const { data: roles } = await sb.from("user_roles").select("role").eq("user_id", userId);
  const isAdmin = !!roles?.some((r: { role: string }) => r.role === "admin");

  if (profile.account_type === "personal" && profile.roblox_username) {
    const bal = await fetchRobloxBalance(profile.roblox_username);
    if (bal !== null && Number(bal) !== Number(profile.credits)) {
      await sb.from("profiles").update({ credits: bal }).eq("id", userId);
      profile.credits = bal;
    }
  } else if (profile.account_type === "corporate" && profile.roblox_bank) {
    const bal = await fetchRobloxBankBalance(profile.roblox_bank);
    if (bal !== null && Number(bal) !== Number(profile.credits)) {
      await sb.from("profiles").update({ credits: bal }).eq("id", userId);
      profile.credits = bal;
    }
  }
  // Run cheap maintenance on each session check
  await sb.rpc("expire_old_stacks");
  await sb.rpc("process_due_salaries");

  // Pending counts
  const { data: friendReq } = await sb.from("friendships").select("id", { count: "exact", head: false })
    .eq("addressee_id", userId).eq("status", "pending");
  const { data: groupInv } = await sb.from("group_invites").select("id")
    .eq("invited_user", userId).eq("status", "pending");

  // allowed categories
  const { data: allowed } = await sb.rpc("allowed_categories_for", { _user_id: userId });
  const { data: manage } = await sb.rpc("manage_categories_for", { _user_id: userId });

  return {
    ...profile,
    isAdmin,
    pendingFriends: friendReq?.length ?? 0,
    pendingGroups: groupInv?.length ?? 0,
    allowedCategoryIds: (allowed as string[]) ?? [],
    manageCategoryIds: (manage as string[]) ?? [],
  };
});

export const updateTheme = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ theme: z.enum(["dark", "light"]) }).parse(input))
  .handler(async ({ data }) => {
    const userId = getSessionUserId();
    if (!userId) throw new Error("Não autenticado");
    await sb.from("profiles").update({ theme: data.theme }).eq("id", userId);
    return { ok: true };
  });

export const updateAvatar = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ avatar_url: z.string().url().nullable() }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = getSessionUserId();
    if (!userId) throw new Error("Não autenticado");
    await sb.from("profiles").update({ avatar_url: data.avatar_url }).eq("id", userId);
    return { ok: true };
  });

export const updateRoblox = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      account_type: z.enum(["personal", "corporate"]),
      roblox_username: z.string().trim().max(64).optional().nullable(),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = getSessionUserId();
    if (!userId) throw new Error("Não autenticado");
    await sb.from("profiles").update({
      account_type: data.account_type,
      roblox_username: data.roblox_username || null,
    }).eq("id", userId);
    return { ok: true };
  });
