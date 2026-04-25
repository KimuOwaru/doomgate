import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sb } from "./sb";
import { getSessionUserId } from "./session";

async function requireUser() {
  const id = getSessionUserId();
  if (!id) throw new Error("Não autenticado");
  return id;
}

async function getMember(groupId: string, userId: string) {
  const { data } = await sb.from("group_members").select("group_id, user_id, role, muted")
    .eq("group_id", groupId).eq("user_id", userId).maybeSingle();
  return data as { group_id: string; user_id: string; role: string; muted: boolean } | null;
}

async function isGroupAdmin(groupId: string, userId: string) {
  const m = await getMember(groupId, userId);
  if (!m) return false;
  if (m.role === "admin") return true;
  const { data: g } = await sb.from("chat_groups").select("owner_id").eq("id", groupId).maybeSingle();
  return g?.owner_id === userId;
}

export const listGroupMembers = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ group_id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const me = await getMember(data.group_id, userId);
    if (!me) throw new Error("Não pertence");
    const { data: rows } = await sb.from("group_members")
      .select("user_id, role, muted, profiles:user_id(username, display_name, avatar_url)")
      .eq("group_id", data.group_id);
    const { data: g } = await sb.from("chat_groups").select("owner_id").eq("id", data.group_id).maybeSingle();
    return { members: rows ?? [], owner_id: g?.owner_id ?? null, my_role: me.role, my_muted: me.muted };
  });

export const setMemberRole = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ group_id: z.string().uuid(), user_id: z.string().uuid(), role: z.enum(["admin", "member"]) }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = await requireUser();
    if (!(await isGroupAdmin(data.group_id, userId))) throw new Error("Sem permissão");
    const { data: g } = await sb.from("chat_groups").select("owner_id").eq("id", data.group_id).maybeSingle();
    if (g?.owner_id === data.user_id && data.role !== "admin") throw new Error("Owner é sempre admin");
    await sb.from("group_members").update({ role: data.role })
      .eq("group_id", data.group_id).eq("user_id", data.user_id);
    return { ok: true };
  });

export const setMemberMuted = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ group_id: z.string().uuid(), user_id: z.string().uuid(), muted: z.boolean() }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = await requireUser();
    if (!(await isGroupAdmin(data.group_id, userId))) throw new Error("Sem permissão");
    const { data: g } = await sb.from("chat_groups").select("owner_id").eq("id", data.group_id).maybeSingle();
    if (g?.owner_id === data.user_id) throw new Error("Não pode silenciar o owner");
    await sb.from("group_members").update({ muted: data.muted })
      .eq("group_id", data.group_id).eq("user_id", data.user_id);
    return { ok: true };
  });

export const removeMember = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ group_id: z.string().uuid(), user_id: z.string().uuid() }).parse(input)
  )
  .handler(async ({ data }) => {
    const userId = await requireUser();
    if (!(await isGroupAdmin(data.group_id, userId))) throw new Error("Sem permissão");
    const { data: g } = await sb.from("chat_groups").select("owner_id").eq("id", data.group_id).maybeSingle();
    if (g?.owner_id === data.user_id) throw new Error("Não pode remover o owner");
    await sb.from("group_members").delete().eq("group_id", data.group_id).eq("user_id", data.user_id);
    return { ok: true };
  });

export const leaveGroup = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ group_id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const { data: g } = await sb.from("chat_groups").select("owner_id").eq("id", data.group_id).maybeSingle();
    if (g?.owner_id === userId) throw new Error("Owner não pode sair (apague o grupo)");
    await sb.from("group_members").delete().eq("group_id", data.group_id).eq("user_id", userId);
    return { ok: true };
  });

export const deleteGroup = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ group_id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const userId = await requireUser();
    const { data: g } = await sb.from("chat_groups").select("owner_id").eq("id", data.group_id).maybeSingle();
    if (g?.owner_id !== userId) throw new Error("Só o owner pode apagar");
    await sb.from("chat_groups").delete().eq("id", data.group_id);
    return { ok: true };
  });
