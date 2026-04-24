import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { setSessionCookie, clearSessionCookie, getSessionUserId } from "./session";

// We use pgcrypto's crypt() to verify password hashes via an RPC-equivalent SQL.
// Since we can't easily call SQL freely with supabase-js, we expose a simple check
// using a Postgres function. For simplicity, do password verify in SQL via "rpc".
// We'll create a helper that calls rest via raw query through a Postgres function.

async function verifyPassword(username: string, password: string) {
  // Use a server-side SQL via postgrest function: we'll add it on the fly via .rpc
  // To avoid creating an extra SQL function, do a bcrypt verify in SQL through .rpc('verify_login')
  // Migration creates it lazily below if missing — but simpler: use a 1-call .rpc
  const { data, error } = await supabaseAdmin.rpc("verify_login", {
    _username: username,
    _password: password,
  });
  if (error) return null;
  return data as string | null; // returns user id or null
}

export const login = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      username: z.string().trim().min(1).max(64),
      password: z.string().min(1).max(200),
    }).parse
  )
  .handler(async ({ data }) => {
    const userId = await verifyPassword(data.username, data.password);
    if (!userId) throw new Error("Usuário ou senha inválidos");
    setSessionCookie(userId);
    return { ok: true, userId };
  });

export const register = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      username: z.string().trim().min(3).max(32).regex(/^[a-zA-Z0-9_]+$/, "Apenas letras, números e _"),
      password: z.string().min(4).max(200),
    }).parse
  )
  .handler(async ({ data }) => {
    const { data: existing } = await supabaseAdmin
      .from("profiles").select("id").ilike("username", data.username).maybeSingle();
    if (existing) throw new Error("Nome de usuário já existe");

    const { data: created, error } = await supabaseAdmin.rpc("create_profile", {
      _username: data.username,
      _password: data.password,
    });
    if (error || !created) throw new Error(error?.message || "Erro ao criar conta");
    setSessionCookie(created as string);
    return { ok: true, userId: created };
  });

export const logout = createServerFn({ method: "POST" }).handler(async () => {
  clearSessionCookie();
  return { ok: true };
});

export const me = createServerFn({ method: "GET" }).handler(async () => {
  const userId = getSessionUserId();
  if (!userId) return null;
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("id,username,display_name,avatar_url,credits,account_type,roblox_username,theme")
    .eq("id", userId)
    .maybeSingle();
  if (!profile) return null;
  const { data: roles } = await supabaseAdmin
    .from("user_roles").select("role").eq("user_id", userId);
  const isAdmin = !!roles?.some((r) => r.role === "admin");

  // Sync Roblox balance if personal + has roblox_username
  if (profile.account_type === "personal" && profile.roblox_username) {
    const balance = await fetchRobloxBalance(profile.roblox_username);
    if (balance !== null && Number(balance) !== Number(profile.credits)) {
      await supabaseAdmin.from("profiles").update({ credits: balance }).eq("id", userId);
      profile.credits = balance as never;
    }
  }
  return { ...profile, isAdmin };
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
