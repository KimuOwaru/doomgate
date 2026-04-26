import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sb } from "./sb";
import { getSessionUserId } from "./session";
import { syncManyUsers } from "./roblox-sync";

const LOCK_SECONDS = 10;

async function requireUser() {
  const id = getSessionUserId();
  if (!id) throw new Error("Não autenticado");
  return id;
}

async function loadTrade(id: string) {
  const { data: trade } = await sb.from("trades").select("*").eq("id", id).maybeSingle();
  if (!trade) throw new Error("Troca não encontrada");
  return trade;
}

async function ensureMember(trade: { initiator_id: string; partner_id: string }, userId: string) {
  if (trade.initiator_id !== userId && trade.partner_id !== userId) throw new Error("Sem acesso");
}

export const createTradeRequest = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ to_username: z.string().trim().min(1), note: z.string().max(200).optional() }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const { data: target } = await sb.from("profiles").select("id, username")
      .ilike("username", data.to_username).maybeSingle();
    if (!target) throw new Error("Usuário não encontrado");
    if (target.id === userId) throw new Error("Não pode trocar consigo mesmo");
    // Bloqueia se já existe troca ativa entre os dois
    const { data: existing } = await sb.from("trades")
      .select("id, status")
      .or(`and(initiator_id.eq.${userId},partner_id.eq.${target.id}),and(initiator_id.eq.${target.id},partner_id.eq.${userId})`)
      .in("status", ["pending", "accepted", "locked"]);
    if (existing && existing.length > 0) throw new Error("Já existe uma troca ativa com esse usuário");
    const { data: row, error } = await sb.from("trades").insert({
      initiator_id: userId, partner_id: target.id, note: data.note ?? null,
    }).select().single();
    if (error) throw new Error(error.message);
    return row;
  });

export const respondTradeRequest = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), accept: z.boolean() }).parse(input))
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const trade = await loadTrade(data.id);
    if (trade.partner_id !== userId) throw new Error("Apenas o destinatário pode responder");
    if (trade.status !== "pending") throw new Error("Já respondida");
    await sb.from("trades").update({
      status: data.accept ? "accepted" : "declined",
      updated_at: new Date().toISOString(),
    }).eq("id", data.id);
    return { ok: true };
  });

export const cancelTrade = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const trade = await loadTrade(data.id);
    await ensureMember(trade, userId);
    if (["completed", "cancelled", "declined", "expired"].includes(trade.status)) return { ok: true };
    await sb.from("trades").update({
      status: "cancelled", cancelled_by: userId, updated_at: new Date().toISOString(),
    }).eq("id", data.id);
    return { ok: true };
  });

export const addTradeOffer = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      trade_id: z.string().uuid(),
      kind: z.enum(["money", "item"]),
      amount: z.coerce.number().positive().optional(),
      inventory_id: z.string().uuid().optional(),
      quantity: z.coerce.number().int().min(1).optional(),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const trade = await loadTrade(data.trade_id);
    await ensureMember(trade, userId);
    if (!["accepted", "locked"].includes(trade.status)) throw new Error("Troca não aberta");
    // Se estava locked, qualquer mudança quebra os accepts
    if (trade.status === "locked") {
      await sb.from("trades").update({
        status: "accepted", initiator_accepted: false, partner_accepted: false, locked_at: null,
        updated_at: new Date().toISOString(),
      }).eq("id", data.trade_id);
    } else {
      // Reset accepts em qualquer alteração
      await sb.from("trades").update({
        initiator_accepted: false, partner_accepted: false, updated_at: new Date().toISOString(),
      }).eq("id", data.trade_id);
    }
    if (data.kind === "money") {
      if (!data.amount || data.amount <= 0) throw new Error("Valor inválido");
      const { data: prof } = await sb.from("profiles").select("credits").eq("id", userId).single();
      if (Number(prof?.credits ?? 0) < data.amount) throw new Error("Saldo insuficiente");
      const { data: row, error } = await sb.from("trade_offers").insert({
        trade_id: data.trade_id, user_id: userId, kind: "money", amount: data.amount,
      }).select().single();
      if (error) throw new Error(error.message);
      return row;
    }
    if (!data.inventory_id || !data.quantity) throw new Error("Item inválido");
    const { data: inv } = await sb.from("inventory").select("*, products(name)").eq("id", data.inventory_id).maybeSingle();
    if (!inv || inv.user_id !== userId) throw new Error("Item não pertence a você");
    if (inv.quantity < data.quantity) throw new Error("Quantidade maior que o estoque");
    const { data: row, error } = await sb.from("trade_offers").insert({
      trade_id: data.trade_id, user_id: userId, kind: "item",
      inventory_id: data.inventory_id, product_id: inv.product_id,
      quantity: data.quantity, expires_at: inv.expires_at,
    }).select().single();
    if (error) throw new Error(error.message);
    return row;
  });

export const removeTradeOffer = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const { data: off } = await sb.from("trade_offers").select("*").eq("id", data.id).maybeSingle();
    if (!off || off.user_id !== userId) throw new Error("Sem acesso");
    const trade = await loadTrade(off.trade_id);
    if (!["accepted", "locked"].includes(trade.status)) throw new Error("Troca não aberta");
    await sb.from("trade_offers").delete().eq("id", data.id);
    await sb.from("trades").update({
      status: "accepted", initiator_accepted: false, partner_accepted: false, locked_at: null,
      updated_at: new Date().toISOString(),
    }).eq("id", trade.id);
    return { ok: true };
  });

export const setTradeAccept = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ trade_id: z.string().uuid(), accept: z.boolean() }).parse(input))
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const trade = await loadTrade(data.trade_id);
    await ensureMember(trade, userId);
    if (!["accepted", "locked"].includes(trade.status)) throw new Error("Troca não aberta");
    const isInitiator = trade.initiator_id === userId;
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (isInitiator) patch.initiator_accepted = data.accept;
    else patch.partner_accepted = data.accept;
    await sb.from("trades").update(patch).eq("id", trade.id);

    const both = (isInitiator ? data.accept : trade.initiator_accepted) &&
                 (isInitiator ? trade.partner_accepted : data.accept);
    if (both) {
      await sb.from("trades").update({
        status: "locked", locked_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }).eq("id", trade.id);
    } else if (trade.status === "locked") {
      await sb.from("trades").update({
        status: "accepted", locked_at: null, updated_at: new Date().toISOString(),
      }).eq("id", trade.id);
    }
    return { ok: true };
  });

// Chamada periódica pelo cliente — finaliza trocas em "locked" cujo timer estourou.
export const tickTrade = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ trade_id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const trade = await loadTrade(data.trade_id);
    await ensureMember(trade, userId);
    if (trade.status !== "locked" || !trade.locked_at) return { status: trade.status };
    const elapsed = (Date.now() - new Date(trade.locked_at).getTime()) / 1000;
    if (elapsed >= LOCK_SECONDS) {
      const { error } = await sb.rpc("execute_trade", { _trade_id: trade.id });
      if (error) {
        await sb.from("trades").update({
          status: "accepted", initiator_accepted: false, partner_accepted: false, locked_at: null,
          updated_at: new Date().toISOString(), note: (trade.note ?? "") + " | Falha: " + error.message,
        }).eq("id", trade.id);
        throw new Error(error.message);
      }
      await syncManyUsers([trade.initiator_id, trade.partner_id]);
      return { status: "completed" };
    }
    return { status: "locked", remaining: Math.max(0, LOCK_SECONDS - elapsed) };
  });

export const getTrade = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const trade = await loadTrade(data.id);
    await ensureMember(trade, userId);
    const { data: offers } = await sb.from("trade_offers")
      .select("id, user_id, kind, amount, inventory_id, product_id, quantity, expires_at, products(name, image_url)")
      .eq("trade_id", trade.id);
    const { data: profs } = await sb.from("profiles").select("id, username, display_name, avatar_url, credits")
      .in("id", [trade.initiator_id, trade.partner_id]);
    return { trade, offers: offers ?? [], profiles: profs ?? [], lock_seconds: LOCK_SECONDS };
  });

export const listTrades = createServerFn({ method: "GET" }).handler(async () => {
  const userId = await requireUser();
  const { data } = await sb.from("trades")
    .select("*, initiator:profiles!trades_initiator_id_fkey(username), partner:profiles!trades_partner_id_fkey(username)")
    .or(`initiator_id.eq.${userId},partner_id.eq.${userId}`)
    .order("created_at", { ascending: false }).limit(50);
  return data ?? [];
});
