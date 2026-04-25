import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, useCallback } from "react";
import {
  listFriends, sendFriendRequest, respondFriendRequest,
  listGroups, listInvites, createGroup, inviteToGroup, respondGroupInvite,
  sendMessage, listMessages,
} from "@/lib/api.functions";
import {
  listGroupMembers, setMemberRole, setMemberMuted, removeMember, leaveGroup, deleteGroup,
} from "@/lib/group.functions";
import { uploadImage } from "@/lib/upload.functions";
import { useAuth } from "@/lib/auth-context";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Image as ImageIcon, Send, UserPlus, Users, Check, X, Settings2, Crown, MicOff, Mic, UserMinus, LogOut, Trash2 } from "lucide-react";

export const Route = createFileRoute("/chat")({ component: ChatPage });

type Friend = {
  id: string; status: string; requester_id: string; addressee_id: string;
  requester: { username: string; display_name: string | null; avatar_url: string | null } | null;
  addressee: { username: string; display_name: string | null; avatar_url: string | null } | null;
};
type Group = { id: string; name: string; owner_id: string };
type Invite = { id: string; group_id: string; chat_groups: { name: string } | null; inviter: { username: string } | null };
type Msg = { id: string; body: string | null; image_url: string | null; created_at: string; sender_id: string; profiles: { username: string } | null };
type Member = { user_id: string; role: string; muted: boolean; profiles: { username: string; display_name: string | null; avatar_url: string | null } | null };

function ChatPage() {
  const { user } = useAuth();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [active, setActive] = useState<{ kind: "user" | "group"; key: string; label: string } | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [addUsername, setAddUsername] = useState("");
  const [newGroup, setNewGroup] = useState("");
  const [inviteUser, setInviteUser] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const reloadAll = useCallback(async () => {
    const [f, g, i] = await Promise.all([listFriends(), listGroups(), listInvites()]);
    const newFriends = f as Friend[];
    const newInvites = i as Invite[];
    // Auto-abrir DM ao detectar nova amizade aceita (que ainda não estava aberta)
    if (active === null) {
      // pula
    }
    setFriends(newFriends);
    setGroups(g as Group[]);
    setInvites(newInvites);
    return { friends: newFriends, groups: g as Group[], invites: newInvites };
  }, [active]);

  useEffect(() => { void reloadAll(); }, [reloadAll]);

  // Polling rápido para sidebar (pedidos/amizades/grupos)
  useEffect(() => {
    const i = setInterval(() => { void reloadAll(); }, 4000);
    return () => clearInterval(i);
  }, [reloadAll]);

  const loadMsgs = useCallback(async () => {
    if (!active) return;
    const r = await listMessages({
      data: active.kind === "user" ? { with_username: active.label } : { group_id: active.key },
    });
    setMessages((prev) => {
      const next = r as Msg[];
      // Auto scroll only if user already at bottom
      const el = scrollRef.current;
      const atBottom = el ? (el.scrollHeight - el.scrollTop - el.clientHeight < 80) : true;
      setTimeout(() => {
        if (atBottom && scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      }, 30);
      return next.length !== prev.length || next[next.length - 1]?.id !== prev[prev.length - 1]?.id ? next : prev;
    });
  }, [active]);

  useEffect(() => {
    if (!active) return;
    void loadMsgs();
    const i = setInterval(loadMsgs, 1500);
    return () => clearInterval(i);
  }, [active?.key, active?.kind, loadMsgs]);

  async function send(image_url?: string) {
    if (!active || (!text.trim() && !image_url)) return;
    try {
      await sendMessage({
        data: {
          ...(active.kind === "user" ? { recipient_username: active.label } : { group_id: active.key }),
          body: text.trim() || null, image_url: image_url ?? null,
        },
      });
      setText("");
      await loadMsgs();
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }
  async function pickImage(file: File) {
    if (file.size > 5 * 1024 * 1024) return toast.error("Máx 5MB");
    try {
      const buf = await file.arrayBuffer();
      const base64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
      const r = await uploadImage({ data: { filename: file.name, content_type: file.type || "image/jpeg", base64 } });
      await send(r.url);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao enviar imagem");
    }
  }

  const acceptedFriends = friends.filter((f) => f.status === "accepted");
  const pendingForMe = friends.filter((f) => f.status === "pending" && f.addressee_id === user?.id);

  function friendUsername(f: Friend) {
    return f.requester_id === user?.id ? f.addressee?.username : f.requester?.username;
  }

  async function acceptFriend(f: Friend) {
    await respondFriendRequest({ data: { id: f.id, accept: true } });
    const u = f.requester?.username;
    await reloadAll();
    if (u) setActive({ kind: "user", key: u, label: u });
    toast.success("Amizade aceita");
  }

  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold text-gradient">Chat</h1>
      <div className="grid md:grid-cols-[280px_1fr] gap-4 h-[75vh]">
        <Card className="p-3 overflow-hidden flex flex-col">
          <Tabs defaultValue="dm" className="flex flex-col flex-1 overflow-hidden">
            <TabsList className="w-full">
              <TabsTrigger value="dm" className="flex-1">DMs</TabsTrigger>
              <TabsTrigger value="groups" className="flex-1">Grupos</TabsTrigger>
              <TabsTrigger value="req" className="flex-1">
                Pedidos {(pendingForMe.length + invites.length) > 0 && <span className="ml-1 text-xs bg-primary text-primary-foreground rounded-full px-1.5">{pendingForMe.length + invites.length}</span>}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="dm" className="flex-1 overflow-y-auto space-y-2 mt-2">
              <div className="flex gap-1">
                <Input placeholder="user..." value={addUsername} onChange={(e) => setAddUsername(e.target.value)} className="text-xs" />
                <Button size="sm" onClick={async () => {
                  try { await sendFriendRequest({ data: { username: addUsername } }); toast.success("Pedido enviado"); setAddUsername(""); await reloadAll(); }
                  catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
                }}><UserPlus className="h-3 w-3" /></Button>
              </div>
              {acceptedFriends.map((f) => {
                const u = friendUsername(f) ?? "";
                const av = f.requester_id === user?.id ? f.addressee?.avatar_url : f.requester?.avatar_url;
                return (
                  <button key={f.id} onClick={() => setActive({ kind: "user", key: u, label: u })}
                    className={`w-full text-left px-2 py-2 rounded text-sm hover:bg-accent flex items-center gap-2 ${active?.label === u && active.kind === "user" ? "bg-accent" : ""}`}>
                    {av ? <img src={av} alt="" className="h-7 w-7 rounded-full object-cover" /> : <div className="h-7 w-7 rounded-full bg-muted" />}
                    <span>@{u}</span>
                  </button>
                );
              })}
            </TabsContent>

            <TabsContent value="groups" className="flex-1 overflow-y-auto space-y-2 mt-2">
              <div className="flex gap-1">
                <Input placeholder="novo grupo" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} className="text-xs" />
                <Button size="sm" onClick={async () => {
                  if (!newGroup.trim()) return;
                  try { await createGroup({ data: { name: newGroup } }); setNewGroup(""); await reloadAll(); }
                  catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
                }}><Users className="h-3 w-3" /></Button>
              </div>
              {groups.map((g) => (
                <button key={g.id} onClick={() => setActive({ kind: "group", key: g.id, label: g.name })}
                  className={`w-full text-left px-2 py-2 rounded text-sm hover:bg-accent ${active?.key === g.id ? "bg-accent" : ""}`}>
                  # {g.name}
                </button>
              ))}
            </TabsContent>

            <TabsContent value="req" className="flex-1 overflow-y-auto space-y-3 mt-2">
              {pendingForMe.length > 0 && <div className="text-xs text-muted-foreground">Amizades</div>}
              {pendingForMe.map((f) => (
                <div key={f.id} className="flex items-center justify-between bg-muted/50 rounded p-2">
                  <span className="text-sm">@{f.requester?.username}</span>
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => acceptFriend(f)}><Check className="h-3 w-3" /></Button>
                    <Button size="sm" variant="ghost" onClick={async () => { await respondFriendRequest({ data: { id: f.id, accept: false } }); await reloadAll(); }}><X className="h-3 w-3" /></Button>
                  </div>
                </div>
              ))}
              {invites.length > 0 && <div className="text-xs text-muted-foreground">Grupos</div>}
              {invites.map((i) => (
                <div key={i.id} className="flex items-center justify-between bg-muted/50 rounded p-2">
                  <span className="text-sm">#{i.chat_groups?.name} <span className="text-xs text-muted-foreground">por @{i.inviter?.username}</span></span>
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={async () => {
                      await respondGroupInvite({ data: { id: i.id, accept: true } });
                      const r = await reloadAll();
                      const g = r.groups.find((x) => x.id === i.group_id);
                      if (g) setActive({ kind: "group", key: g.id, label: g.name });
                      toast.success("Você entrou no grupo");
                    }}><Check className="h-3 w-3" /></Button>
                    <Button size="sm" variant="ghost" onClick={async () => { await respondGroupInvite({ data: { id: i.id, accept: false } }); await reloadAll(); }}><X className="h-3 w-3" /></Button>
                  </div>
                </div>
              ))}
            </TabsContent>
          </Tabs>
        </Card>

        <Card className="flex flex-col overflow-hidden">
          {!active ? (
            <div className="flex-1 grid place-items-center text-muted-foreground">Selecione uma conversa</div>
          ) : (
            <>
              <div className="border-b border-border p-3 flex items-center justify-between gap-2 flex-wrap">
                <div className="font-medium">{active.kind === "group" ? `# ${active.label}` : `@ ${active.label}`}</div>
                {active.kind === "group" && (
                  <div className="flex gap-1 items-center flex-wrap">
                    <Input placeholder="convidar @user" value={inviteUser} onChange={(e) => setInviteUser(e.target.value)} className="text-xs h-8 w-36" />
                    <Button size="sm" variant="outline" onClick={async () => {
                      try { await inviteToGroup({ data: { group_id: active.key, username: inviteUser } }); toast.success("Convite enviado"); setInviteUser(""); }
                      catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
                    }}>Convidar</Button>
                    <GroupManageDialog groupId={active.key} groupName={active.label} onAfterDelete={() => { setActive(null); void reloadAll(); }} onAfterLeave={() => { setActive(null); void reloadAll(); }} />
                  </div>
                )}
              </div>
              <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-2">
                {messages.map((m) => {
                  const mine = m.sender_id === user?.id;
                  return (
                    <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${mine ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                        {!mine && <div className="text-[10px] opacity-70 mb-0.5">@{m.profiles?.username}</div>}
                        {m.image_url && <img src={m.image_url} alt="" className="rounded-lg mb-1 max-h-60" />}
                        {m.body && <div className="whitespace-pre-wrap break-words">{m.body}</div>}
                        <div className="text-[10px] opacity-60 mt-0.5">{new Date(m.created_at).toLocaleTimeString()}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="border-t border-border p-2 flex gap-2">
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && pickImage(e.target.files[0])} />
                <Button size="icon" variant="ghost" onClick={() => fileRef.current?.click()} title="Enviar imagem"><ImageIcon className="h-4 w-4" /></Button>
                <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} placeholder="Mensagem..." />
                <Button onClick={() => send()}><Send className="h-4 w-4" /></Button>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

function GroupManageDialog({ groupId, groupName, onAfterDelete, onAfterLeave }: { groupId: string; groupName: string; onAfterDelete: () => void; onAfterLeave: () => void }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [myRole, setMyRole] = useState<string>("member");

  const reload = useCallback(async () => {
    try {
      const r = await listGroupMembers({ data: { group_id: groupId } });
      setMembers(r.members as Member[]);
      setOwnerId(r.owner_id);
      setMyRole(r.my_role);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro");
    }
  }, [groupId]);

  useEffect(() => { if (open) void reload(); }, [open, reload]);

  const isAdmin = myRole === "admin" || ownerId === user?.id;
  const isOwner = ownerId === user?.id;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" title="Gerenciar grupo"><Settings2 className="h-4 w-4" /></Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Gerenciar #{groupName}</DialogTitle></DialogHeader>
        <div className="space-y-2 max-h-[60vh] overflow-y-auto">
          {members.map((m) => {
            const isOwnerRow = m.user_id === ownerId;
            return (
              <div key={m.user_id} className="flex items-center gap-2 p-2 rounded border border-border">
                {m.profiles?.avatar_url ? <img src={m.profiles.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover" /> : <div className="h-8 w-8 rounded-full bg-muted" />}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium flex items-center gap-1">@{m.profiles?.username} {isOwnerRow && <Crown className="h-3 w-3 text-warning" />}</div>
                  <div className="text-xs text-muted-foreground">{m.role}{m.muted ? " · silenciado" : ""}</div>
                </div>
                {isAdmin && !isOwnerRow && m.user_id !== user?.id && (
                  <div className="flex items-center gap-1">
                    <label className="flex items-center gap-1 text-[10px]" title="Tornar admin">
                      <Switch checked={m.role === "admin"} onCheckedChange={async (v) => {
                        try { await setMemberRole({ data: { group_id: groupId, user_id: m.user_id, role: v ? "admin" : "member" } }); await reload(); }
                        catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
                      }} />
                      adm
                    </label>
                    <Button size="icon" variant="ghost" title={m.muted ? "Desmutar" : "Silenciar"} onClick={async () => {
                      try { await setMemberMuted({ data: { group_id: groupId, user_id: m.user_id, muted: !m.muted } }); await reload(); }
                      catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
                    }}>
                      {m.muted ? <Mic className="h-3 w-3" /> : <MicOff className="h-3 w-3" />}
                    </Button>
                    <Button size="icon" variant="ghost" title="Remover" onClick={async () => {
                      if (!confirm("Remover do grupo?")) return;
                      try { await removeMember({ data: { group_id: groupId, user_id: m.user_id } }); await reload(); }
                      catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
                    }}><UserMinus className="h-3 w-3" /></Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="flex justify-between gap-2 pt-2 border-t border-border">
          {!isOwner && (
            <Button variant="outline" size="sm" onClick={async () => {
              try { await leaveGroup({ data: { group_id: groupId } }); toast.success("Você saiu"); setOpen(false); onAfterLeave(); }
              catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
            }}><LogOut className="h-4 w-4 mr-1" /> Sair</Button>
          )}
          {isOwner && (
            <Button variant="destructive" size="sm" onClick={async () => {
              if (!confirm(`Apagar o grupo #${groupName}? Essa ação não pode ser desfeita.`)) return;
              try { await deleteGroup({ data: { group_id: groupId } }); toast.success("Grupo apagado"); setOpen(false); onAfterDelete(); }
              catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
            }}><Trash2 className="h-4 w-4 mr-1" /> Apagar grupo</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
