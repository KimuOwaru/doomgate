import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sb } from "./sb";
import { getSessionUserId } from "./session";

const TAX_MANAGER_GROUP_NAME = "Gerenciador de Impostos";

async function requireUser() {
  const id = getSessionUserId();
  if (!id) throw new Error("Não autenticado");
  return id;
}

async function isAdmin(userId: string): Promise<boolean> {
  const { data } = await sb.from("user_roles").select("role").eq("user_id", userId);
  return !!data?.some((r: { role: string }) => r.role === "admin");
}

async function getOrCreateManagerGroup(): Promise<string> {
  const { data: existing } = await sb.from("user_groups").select("id").eq("name", TAX_MANAGER_GROUP_NAME).maybeSingle();
  if (existing) return existing.id;
  const { data: row, error } = await sb.from("user_groups").insert({
    name: TAX_MANAGER_GROUP_NAME,
    allowed_category_ids: [],
    manage_category_ids: [],
    can_chat: true,
    can_buy: true,
  }).select().single();
  if (error) throw new Error(error.message);
  return row.id;
}

export const isTaxManager = createServerFn({ method: "GET" }).handler(async () => {
  const userId = await requireUser();
  if (await isAdmin(userId)) return true;
  const groupId = await getOrCreateManagerGroup();
  const { data } = await sb.from("user_group_members").select("user_id").eq("group_id", groupId).eq("user_id", userId).maybeSingle();
  return !!data;
});

async function requireTaxManager(): Promise<string> {
  const userId = await requireUser();
  if (await isAdmin(userId)) return userId;
  const groupId = await getOrCreateManagerGroup();
  const { data } = await sb.from("user_group_members").select("user_id").eq("group_id", groupId).eq("user_id", userId).maybeSingle();
  if (!data) throw new Error("Acesso negado (não é gerenciador de impostos)");
  return userId;
});

// fix above — exporting helper is not necessary, replace with inline
async function requireTaxManagerInternal(): Promise<string> {
  const userId = await requireUser();
  if (await isAdmin(userId)) return userId;
  const groupId = await getOrCreateManagerGroup();
  const { data } = await sb.from("user_group_members").select("user_id").eq("group_id", groupId).eq("user_id", userId).maybeSingle();
  if (!data) throw new Error("Acesso negado");
  return userId;
}

export const listTaxes = createServerFn({ method: "GET" }).handler(async () => {
  await requireTaxManagerInternal();
  const { data: defs } = await sb.from("tax_definitions").select("*").order("created_at", { ascending: false });
  const ids = (defs ?? []).map((d: { id: string }) => d.id);
  let targets: Array<{ id: string; tax_id: string; group_id: string | null; user_id: string | null; group?: { name: string } | null; user?: { username: string } | null }> = [];
  if (ids.length) {
    const { data: ts } = await sb.from("tax_targets")
      .select("id, tax_id, group_id, user_id, group:user_groups(name), user:profiles(username)")
      .in("tax_id", ids);
    targets = (ts ?? []) as typeof targets;
  }
  return { defs: defs ?? [], targets };
});

const TaxSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(80),
  description: z.string().max(500).optional().nullable(),
  image_url: z.string().url().optional().nullable(),
  amount: z.coerce.number().positive(),
  interval_days: z.coerce.number().int().min(1),
  due_days: z.coerce.number().int().min(1),
  active: z.boolean().default(true),
  group_target_ids: z.array(z.string().uuid()).default([]),
  username_targets: z.array(z.string().trim().min(1)).default([]),
});

export const upsertTax = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => TaxSchema.parse(input))
  .handler(async ({ data }) => {
    const userId = await requireTaxManagerInternal();
    const payload = {
      name: data.name,
      description: data.description ?? null,
      image_url: data.image_url ?? null,
      amount: data.amount,
      interval_days: data.interval_days,
      due_days: data.due_days,
      active: data.active,
      created_by: userId,
      updated_at: new Date().toISOString(),
    };
    let taxId = data.id;
    if (taxId) {
      const { error } = await sb.from("tax_definitions").update(payload).eq("id", taxId);
      if (error) throw new Error(error.message);
    } else {
      const { data: row, error } = await sb.from("tax_definitions").insert(payload).select().single();
      if (error) throw new Error(error.message);
      taxId = row.id;
    }
    // Reset targets
    await sb.from("tax_targets").delete().eq("tax_id", taxId);
    const inserts: Array<Record<string, unknown>> = [];
    for (const gid of data.group_target_ids) inserts.push({ tax_id: taxId, group_id: gid });
    if (data.username_targets.length) {
      const { data: profs } = await sb.from("profiles").select("id, username");
      const map = new Map<string, string>();
      (profs ?? []).forEach((p: { id: string; username: string }) => map.set(p.username.toLowerCase(), p.id));
      for (const u of data.username_targets) {
        const id = map.get(u.toLowerCase());
        if (id) inserts.push({ tax_id: taxId, user_id: id });
      }
    }
    if (inserts.length) await sb.from("tax_targets").insert(inserts);
    // Gera ciclo imediatamente
    await sb.rpc("process_tax_cycles");
    return { ok: true, id: taxId };
  });

export const deleteTax = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    await requireTaxManagerInternal();
    await sb.from("tax_definitions").delete().eq("id", data.id);
    return { ok: true };
  });

// Para o usuário comum: lista cobranças dele
export const myTaxCharges = createServerFn({ method: "GET" }).handler(async () => {
  const userId = await requireUser();
  await sb.rpc("process_tax_cycles");
  const { data } = await sb.from("tax_charges")
    .select("*, tax_definitions(name, description, image_url)")
    .eq("user_id", userId)
    .order("status", { ascending: true })
    .order("due_at", { ascending: true })
    .limit(200);
  return data ?? [];
});

export const payTax = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ charge_id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const { data: r, error } = await sb.rpc("pay_tax_charge", { _charge_id: data.charge_id, _user_id: userId });
    if (error) throw new Error(error.message);
    return r;
  });

// Painel do gerenciador: todas as cobranças atrasadas
export const listOverdueCharges = createServerFn({ method: "GET" }).handler(async () => {
  await requireTaxManagerInternal();
  await sb.rpc("process_tax_cycles");
  const { data } = await sb.from("tax_charges")
    .select("*, tax_definitions(name, image_url), profiles(username, display_name)")
    .eq("status", "overdue")
    .order("due_at", { ascending: true })
    .limit(500);
  return data ?? [];
});

// Listar usernames disponíveis (para autocomplete simples)
export const listAllUsernames = createServerFn({ method: "GET" }).handler(async () => {
  await requireTaxManagerInternal();
  const { data } = await sb.from("profiles").select("username").order("username");
  return (data ?? []).map((r: { username: string }) => r.username);
});
