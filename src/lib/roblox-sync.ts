// Sincronização bidirecional com a API externa do Roblox (Supabase secundário).
// Regra: a API externa é a FONTE DE VERDADE para o saldo das contas vinculadas.
// - "pull": ler money da API externa e refletir em profiles.credits
// - "push": após uma mutação local, gravar profiles.credits -> money na API externa
import { sb } from "./sb";

const ROBLOX_SB_URL = "https://arwricmiwnrwwoflypml.supabase.co";
const ROBLOX_SB_KEY = "sb_publishable_tg4gM737pa-KVlxeK1LXKg_LxpvMQr9";

const headers = {
  apikey: ROBLOX_SB_KEY,
  Authorization: `Bearer ${ROBLOX_SB_KEY}`,
  "Content-Type": "application/json",
} as const;

type Profile = {
  id: string;
  account_type: "personal" | "corporate";
  roblox_username: string | null;
  roblox_bank: string | null;
  credits: number;
};

function endpointFor(p: Pick<Profile, "account_type" | "roblox_username" | "roblox_bank">):
  | { table: "users"; column: "user"; value: string }
  | { table: "banks"; column: "bank"; value: string }
  | null {
  if (p.account_type === "personal" && p.roblox_username) {
    return { table: "users", column: "user", value: p.roblox_username };
  }
  if (p.account_type === "corporate" && p.roblox_bank) {
    return { table: "banks", column: "bank", value: p.roblox_bank };
  }
  return null;
}

async function getProfile(userId: string): Promise<Profile | null> {
  const { data } = await sb
    .from("profiles")
    .select("id, account_type, roblox_username, roblox_bank, credits")
    .eq("id", userId)
    .maybeSingle();
  return (data as Profile | null) ?? null;
}

async function fetchExternalMoney(table: "users" | "banks", column: "user" | "bank", value: string): Promise<number | null> {
  try {
    const url = `${ROBLOX_SB_URL}/rest/v1/${table}?${column}=ilike.${encodeURIComponent(value)}&select=money&limit=1`;
    const r = await fetch(url, { headers });
    if (!r.ok) return null;
    const arr = (await r.json()) as Array<{ money: number | string }>;
    if (!arr?.length) return null;
    const v = Number(arr[0].money);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

async function createExternalRow(table: "users" | "banks", column: "user" | "bank", value: string, money: number): Promise<void> {
  try {
    await fetch(`${ROBLOX_SB_URL}/rest/v1/${table}`, {
      method: "POST",
      headers: { ...headers, Prefer: "return=minimal" },
      body: JSON.stringify({ [column]: value, money }),
    });
  } catch {
    // best-effort
  }
}

async function patchExternalMoney(table: "users" | "banks", column: "user" | "bank", value: string, money: number): Promise<void> {
  try {
    const url = `${ROBLOX_SB_URL}/rest/v1/${table}?${column}=ilike.${encodeURIComponent(value)}`;
    await fetch(url, {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=minimal" },
      body: JSON.stringify({ money }),
    });
  } catch {
    // best-effort
  }
}

/** Lê money da API externa e atualiza profiles.credits localmente. Retorna o saldo final. */
export async function pullUserBalance(userId: string): Promise<number | null> {
  const p = await getProfile(userId);
  if (!p) return null;
  const ep = endpointFor(p);
  if (!ep) return Number(p.credits ?? 0);
  const money = await fetchExternalMoney(ep.table, ep.column, ep.value);
  if (money === null) {
    // Linha ainda não existe lá: cria com o saldo atual do site.
    await createExternalRow(ep.table, ep.column, ep.value, Number(p.credits ?? 0));
    return Number(p.credits ?? 0);
  }
  if (Number(p.credits ?? 0) !== money) {
    await sb.from("profiles").update({ credits: money }).eq("id", userId);
  }
  return money;
}

/** Empurra profiles.credits atual -> money na API externa. */
export async function pushUserBalance(userId: string): Promise<void> {
  const p = await getProfile(userId);
  if (!p) return;
  const ep = endpointFor(p);
  if (!ep) return;
  const current = await fetchExternalMoney(ep.table, ep.column, ep.value);
  if (current === null) {
    await createExternalRow(ep.table, ep.column, ep.value, Number(p.credits ?? 0));
    return;
  }
  await patchExternalMoney(ep.table, ep.column, ep.value, Number(p.credits ?? 0));
}


/**
 * Após uma operação local que alterou o saldo:
 * 1) push (local -> externo) para refletir a alteração lá
 * 2) pull (externo -> local) para garantir consistência caso algo tenha mudado em paralelo
 */
export async function syncUserBalance(userId: string): Promise<void> {
  await pushUserBalance(userId);
  await pullUserBalance(userId);
}

export async function syncManyUsers(userIds: string[]): Promise<void> {
  await Promise.all(userIds.filter(Boolean).map((id) => syncUserBalance(id)));
}
