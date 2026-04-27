// Server-only Bloxlink + Roblox external API helpers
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

/**
 * Lookup a Discord ID via the Bloxlink global public API.
 * Throws if the discord account is not linked on Bloxlink.
 */
export async function bloxlinkLookup(discordId: string): Promise<BloxlinkResult> {
  const apiKey = process.env.BLOXLINK_API_KEY;
  if (!apiKey) throw new Error("BLOXLINK_API_KEY não configurada");

  // Global discord-to-roblox endpoint (no guild required)
  const url = `https://api.blox.link/v4/public/discord-to-roblox/${encodeURIComponent(discordId)}`;
  const r = await fetch(url, { headers: { Authorization: apiKey } });
  if (r.status === 404) {
    throw new Error("Sua conta do Discord não está vinculada ao Roblox via Bloxlink. Faça a verificação em https://blox.link e tente de novo.");
  }
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    throw new Error(`Bloxlink falhou (${r.status}): ${t.slice(0, 200)}`);
  }
  const data = (await r.json()) as { robloxID?: string; resolved?: { roblox?: { name?: string; id?: string } } };
  const robloxId = String(data.robloxID ?? data.resolved?.roblox?.id ?? "");
  if (!robloxId) throw new Error("Bloxlink não retornou um Roblox ID");

  // Fetch the username from Roblox public API
  let robloxUsername = data.resolved?.roblox?.name ?? "";
  if (!robloxUsername) {
    try {
      const ur = await fetch(`https://users.roblox.com/v1/users/${robloxId}`);
      if (ur.ok) {
        const uj = (await ur.json()) as { name?: string };
        robloxUsername = uj.name ?? "";
      }
    } catch { /* ignore */ }
  }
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
    // Create
    await fetch(`${ROBLOX_SB_URL}/rest/v1/users`, {
      method: "POST",
      headers: { ...robloxHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({ user: robloxUsername, money: 0 }),
    });
  } catch {
    // best-effort
  }
}
