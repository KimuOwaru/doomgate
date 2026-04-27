// Server-only Bloxlink + Roblox external API helpers
import { sb } from "./sb";

const ROBLOX_SB_URL = "https://arwricmiwnrwwoflypml.supabase.co";
const ROBLOX_SB_KEY = "sb_publishable_tg4gM737pa-KVlxeK1LXKg_LxpvMQr9";
const robloxHeaders = {
  apikey: ROBLOX_SB_KEY,
  Authorization: `Bearer ${ROBLOX_SB_KEY}`,
  "Content-Type": "application/json",
} as const;

export type BloxlinkResult = {
  robloxId: string;
  robloxUsername: string;
};

async function getGuildId(): Promise<string | null> {
  try {
    const { data } = await sb.from("site_settings").select("bloxlink_guild_id").eq("id", 1).maybeSingle();
    const g = (data as { bloxlink_guild_id?: string | null } | null)?.bloxlink_guild_id;
    return g && g.trim() ? g.trim() : null;
  } catch {
    return null;
  }
}

async function fetchRobloxUsername(robloxId: string): Promise<string> {
  try {
    const ur = await fetch(`https://users.roblox.com/v1/users/${robloxId}`);
    if (ur.ok) {
      const uj = (await ur.json()) as { name?: string };
      return uj.name ?? "";
    }
  } catch { /* ignore */ }
  return "";
}

/**
 * Lookup a Discord ID via the Bloxlink API.
 * Tries the configured guild endpoint first, falls back to the global endpoint.
 */
export async function bloxlinkLookup(discordId: string): Promise<BloxlinkResult> {
  const apiKey = process.env.BLOXLINK_API_KEY;
  if (!apiKey) throw new Error("BLOXLINK_API_KEY não configurada");

  const guildId = await getGuildId();
  let robloxId = "";
  let lastErr = "";

  // 1) Try guild-scoped endpoint (preferred)
  if (guildId) {
    try {
      const url = `https://api.blox.link/v4/public/guilds/${encodeURIComponent(guildId)}/discord-to-roblox/${encodeURIComponent(discordId)}`;
      const r = await fetch(url, { headers: { Authorization: apiKey } });
      if (r.ok) {
        const data = (await r.json()) as { robloxID?: string };
        robloxId = String(data.robloxID ?? "");
      } else {
        lastErr = `guild ${r.status}`;
      }
    } catch (e) {
      lastErr = e instanceof Error ? e.message : "guild fetch error";
    }
  }

  // 2) Fallback: global endpoint
  if (!robloxId) {
    try {
      const url = `https://api.blox.link/v4/public/discord-to-roblox/${encodeURIComponent(discordId)}`;
      const r = await fetch(url, { headers: { Authorization: apiKey } });
      if (r.status === 404) {
        throw new Error("Sua conta do Discord não está vinculada ao Roblox via Bloxlink. Faça a verificação em https://blox.link e tente de novo.");
      }
      if (!r.ok) {
        const t = await r.text().catch(() => "");
        throw new Error(`Bloxlink falhou (${r.status}): ${t.slice(0, 160)}${lastErr ? ` | ${lastErr}` : ""}`);
      }
      const data = (await r.json()) as { robloxID?: string; resolved?: { roblox?: { id?: string; name?: string } } };
      robloxId = String(data.robloxID ?? data.resolved?.roblox?.id ?? "");
    } catch (e) {
      if (e instanceof Error) throw e;
      throw new Error("Bloxlink falhou");
    }
  }

  if (!robloxId) throw new Error("Bloxlink não retornou um Roblox ID");

  const robloxUsername = await fetchRobloxUsername(robloxId);
  if (!robloxUsername) throw new Error("Não foi possível obter o nome do Roblox");
  return { robloxId, robloxUsername };
}

/** Garante que existe uma row no `users` da API externa do Roblox para esse username (cria com money=0 se faltar). */
export async function ensureExternalRobloxUser(robloxUsername: string): Promise<void> {
  if (!robloxUsername) return;
  try {
    const checkUrl = `${ROBLOX_SB_URL}/rest/v1/users?user=eq.${encodeURIComponent(robloxUsername)}&select=user&limit=1`;
    const cr = await fetch(checkUrl, { headers: robloxHeaders });
    if (cr.ok) {
      const arr = (await cr.json()) as Array<{ user: string }>;
      if (arr?.length) return;
    }
    await fetch(`${ROBLOX_SB_URL}/rest/v1/users`, {
      method: "POST",
      headers: { ...robloxHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({ user: robloxUsername, money: 0 }),
    });
  } catch {
    // best-effort
  }
}
