import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sb } from "./sb";
import { getSessionUserId } from "./session";

const TAX_MANAGER_GROUP_NAME = "Gerenciador de Impostos";

async function requireExporter() {
  const userId = getSessionUserId();
  if (!userId) throw new Error("Não autenticado");
  const { data: roles } = await sb.from("user_roles").select("role").eq("user_id", userId);
  if (roles?.some((r: { role: string }) => r.role === "admin")) return userId;
  const { data: g } = await sb.from("user_groups").select("id").eq("name", TAX_MANAGER_GROUP_NAME).maybeSingle();
  if (g) {
    const { data: m } = await sb.from("user_group_members").select("user_id").eq("group_id", g.id).eq("user_id", userId).maybeSingle();
    if (m) return userId;
  }
  throw new Error("Acesso negado");
}

export const canExportHistory = createServerFn({ method: "GET" }).handler(async () => {
  try { await requireExporter(); return true; } catch { return false; }
});

export const findProfileIdByUsername = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ username: z.string().trim().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    await requireExporter();
    const { data: row } = await sb.from("profiles").select("id").ilike("username", data.username).maybeSingle();
    return row?.id ?? null;
  });

export const exportUserHistory = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ user_id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    await requireExporter();
    const userId = data.user_id;

    const [profileRes, txRes, invRes, eqRes, taxRes] = await Promise.all([
      sb.from("profiles").select("id, username, display_name, credits, account_type, roblox_username, created_at").eq("id", userId).maybeSingle(),
      sb.from("transactions")
        .select("id, kind, status, amount, quantity, expires_at, note, created_at, from_user, to_user, products(name, item_type, equip_slot, expiry_days)")
        .or(`from_user.eq.${userId},to_user.eq.${userId}`)
        .order("created_at", { ascending: false })
        .limit(2000),
      sb.from("inventory")
        .select("id, quantity, expires_at, created_at, products(name, item_type, equip_slot, expiry_days)")
        .eq("user_id", userId),
      sb.from("equipped_items")
        .select("slot, equipped_at, expires_at, products(name, equip_slot)")
        .eq("user_id", userId),
      sb.from("tax_charges")
        .select("id, amount, status, due_at, paid_at, issued_at, tax_definitions(name)")
        .eq("user_id", userId)
        .order("issued_at", { ascending: false })
        .limit(1000),
    ]);

    const profile = profileRes.data;
    if (!profile) throw new Error("Usuário não encontrado");
    const txs = (txRes.data ?? []) as Array<{ id: string; kind: string; status: string; amount: number | null; quantity: number | null; expires_at: string | null; note: string | null; created_at: string; from_user: string | null; to_user: string | null; products: { name: string; item_type: string; equip_slot: string | null; expiry_days: number | null } | null }>;
    const inv = (invRes.data ?? []) as Array<{ id: string; quantity: number; expires_at: string | null; created_at: string; products: { name: string; item_type: string; equip_slot: string | null; expiry_days: number | null } | null }>;
    const eq = (eqRes.data ?? []) as Array<{ slot: string; equipped_at: string; expires_at: string | null; products: { name: string; equip_slot: string | null } | null }>;
    const taxes = (taxRes.data ?? []) as Array<{ id: string; amount: number; status: string; due_at: string; paid_at: string | null; issued_at: string; tax_definitions: { name: string } | null }>;

    // Money totals
    let spent = 0;
    let received = 0;
    let salaryReceived = 0;
    let taxesPaid = 0;
    for (const t of txs) {
      const amt = Number(t.amount ?? 0);
      if (t.from_user === userId && amt > 0) {
        spent += amt;
        if (t.note?.toLowerCase().startsWith("imposto")) taxesPaid += amt;
      }
      if (t.to_user === userId && amt > 0) {
        received += amt;
        if (t.note?.toLowerCase().startsWith("salário")) salaryReceived += amt;
      }
    }
    const pendingTaxes = taxes.filter((c) => c.status === "pending" || c.status === "overdue");

    const fmt = (d: string | null) => d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "-";
    const lines: string[] = [];
    lines.push(`HISTÓRICO DE MOVIMENTAÇÃO`);
    lines.push(`Usuário: ${profile.display_name || profile.username} (@${profile.username})`);
    lines.push(`Tipo de conta: ${profile.account_type}`);
    if (profile.roblox_username) lines.push(`Roblox: ${profile.roblox_username}`);
    lines.push(`Criado em: ${fmt(profile.created_at)}`);
    lines.push(`Gerado em: ${fmt(new Date().toISOString())}`);
    lines.push("");
    lines.push(`=== RESUMO FINANCEIRO ===`);
    lines.push(`Saldo atual: ${Number(profile.credits).toFixed(2)}`);
    lines.push(`Total recebido: ${received.toFixed(2)}`);
    lines.push(`Total gasto: ${spent.toFixed(2)}`);
    lines.push(`Salários recebidos: ${salaryReceived.toFixed(2)}`);
    lines.push(`Impostos pagos: ${taxesPaid.toFixed(2)}`);
    lines.push("");

    lines.push(`=== INVENTÁRIO ATUAL (${inv.length} stacks) ===`);
    for (const i of inv) {
      const p = i.products;
      const tipo = p?.item_type === "equipment" ? `equipamento/${p?.equip_slot ?? "-"}` : "normal";
      const exp = i.expires_at ? ` | expira em ${fmt(i.expires_at)}` : "";
      lines.push(`- ${p?.name ?? "?"} x${i.quantity} [${tipo}]${exp}`);
    }
    lines.push("");

    lines.push(`=== ITENS EQUIPADOS (${eq.length}) ===`);
    for (const e of eq) {
      const exp = e.expires_at ? ` | expira em ${fmt(e.expires_at)}` : "";
      lines.push(`- [${e.slot}] ${e.products?.name ?? "?"} (equipado em ${fmt(e.equipped_at)})${exp}`);
    }
    lines.push("");

    lines.push(`=== IMPOSTOS PENDENTES (${pendingTaxes.length}) ===`);
    for (const c of pendingTaxes) {
      lines.push(`- ${c.tax_definitions?.name ?? "?"} | ${Number(c.amount).toFixed(2)} | ${c.status} | vence ${fmt(c.due_at)}`);
    }
    lines.push("");

    lines.push(`=== HISTÓRICO DE IMPOSTOS (últimos ${taxes.length}) ===`);
    for (const c of taxes) {
      const paid = c.paid_at ? ` | pago em ${fmt(c.paid_at)}` : "";
      lines.push(`- ${fmt(c.issued_at)} | ${c.tax_definitions?.name ?? "?"} | ${Number(c.amount).toFixed(2)} | ${c.status}${paid}`);
    }
    lines.push("");

    lines.push(`=== TRANSAÇÕES (últimas ${txs.length}) ===`);
    for (const t of txs) {
      const dir = t.from_user === userId ? "SAÍDA" : "ENTRADA";
      const amt = t.amount != null ? `${Number(t.amount).toFixed(2)}` : "-";
      const item = t.products ? ` | item: ${t.products.name} x${t.quantity ?? 1}${t.expires_at ? ` (val: ${fmt(t.expires_at)})` : ""}` : "";
      const note = t.note ? ` | ${t.note}` : "";
      lines.push(`- ${fmt(t.created_at)} | ${dir} | ${t.kind} | ${amt} | ${t.status}${item}${note}`);
    }

    const filename = `historico_${profile.username}_${new Date().toISOString().slice(0, 10)}.txt`;
    return { filename, content: lines.join("\n") };
  });
