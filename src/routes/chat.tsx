import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  listFriends, sendFriendRequest, respondFriendRequest,
  listGroups, listInvites, createGroup, inviteToGroup, respondGroupInvite,
  sendMessage, listMessages,
} from "@/lib/api.functions";
import { uploadImage } from "@/lib/upload.functions";
import { useAuth } from "@/lib/auth-context";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Image as ImageIcon, Send, UserPlus, Users, Check, X } from "lucide-react";

export const Route = createFileRoute("/chat")({
  component: ChatPage,
});

type Friend = {
  id: string; status: string; requester_id: string; addressee_id: string;
  requester: { username: string; display_name: string | null } | null;
  addressee: { username: string; display_name: string | null } | null;
};
type Group = { id: string; name: string };
type Invite = { id: string; group_id: string; chat_groups: { name: string } | null; inviter: { username: string } | null };
type Msg = { id: string; body: string | null; image_url: string | null; created_at: string; sender_id: string; profiles: { username: string } | null };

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

  async function reloadAll() {
    const [f, g, i] = await Promise.all([listFriends(), listGroups(), listInvites()]);
    setFriends(f as Friend[]); setGroups(g as Group[]); setInvites(i as Invite[]);
  }
  useEffect(() => { void reloadAll(); }, []);

  async function loadMsgs() {
    if (!active) return;
    const r = await listMessages({
      data: active.kind === "user" ? { with_username: active.label } : { group_id: active.key },
    });
    setMessages(r as Msg[]);
    setTimeout(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight }), 50);
  }
  useEffect(() => {
    if (!active) return;
    void loadMsgs();
    const i = setInterval(loadMsgs, 3000);
    return () => clearInterval(i);
  }, [active?.key]);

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
    const buf = await file.arrayBuffer();
    const base64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
    const r = await uploadImage({ data: { filename: file.name, content_type: file.type, base64 } });
    await send(r.url);
  }

  const acceptedFriends = friends.filter((f) => f.status === "accepted");
  const pendingForMe = friends.filter((f) => f.status === "pending" && f.addressee_id === user?.id);

  function friendLabel(f: Friend) {
    return f.requester_id === user?.id ? f.addressee?.username : f.requester?.username;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold text-gradient">Chat</h1>
      <div className="grid md:grid-cols-[280px_1fr] gap-4 h-[70vh]">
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
                const u = friendLabel(f) ?? "";
                return (
                  <button key={f.id} onClick={() => setActive({ kind: "user", key: u, label: u })}
                    className={`w-full text-left px-2 py-2 rounded text-sm hover:bg-accent ${active?.label === u ? "bg-accent" : ""}`}>
                    @{u}
                  </button>
                );
              })}
            </TabsContent>

            <TabsContent value="groups" className="flex-1 overflow-y-auto space-y-2 mt-2">
              <div className="flex gap-1">
                <Input placeholder="novo grupo" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} className="text-xs" />
                <Button size="sm" onClick={async () => {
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
                    <Button size="sm" variant="ghost" onClick={async () => { await respondFriendRequest({ data: { id: f.id, accept: true } }); await reloadAll(); }}><Check className="h-3 w-3" /></Button>
                    <Button size="sm" variant="ghost" onClick={async () => { await respondFriendRequest({ data: { id: f.id, accept: false } }); await reloadAll(); }}><X className="h-3 w-3" /></Button>
                  </div>
                </div>
              ))}
              {invites.length > 0 && <div className="text-xs text-muted-foreground">Grupos</div>}
              {invites.map((i) => (
                <div key={i.id} className="flex items-center justify-between bg-muted/50 rounded p-2">
                  <span className="text-sm">#{i.chat_groups?.name} <span className="text-xs text-muted-foreground">por @{i.inviter?.username}</span></span>
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={async () => { await respondGroupInvite({ data: { id: i.id, accept: true } }); await reloadAll(); }}><Check className="h-3 w-3" /></Button>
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
              <div className="border-b border-border p-3 flex items-center justify-between">
                <div className="font-medium">{active.kind === "group" ? `# ${active.label}` : `@ ${active.label}`}</div>
                {active.kind === "group" && (
                  <div className="flex gap-1">
                    <Input placeholder="convidar @user" value={inviteUser} onChange={(e) => setInviteUser(e.target.value)} className="text-xs h-8 w-40" />
                    <Button size="sm" variant="outline" onClick={async () => {
                      try { await inviteToGroup({ data: { group_id: active.key, username: inviteUser } }); toast.success("Convite enviado"); setInviteUser(""); }
                      catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
                    }}>Convidar</Button>
                  </div>
                )}
              </div>
              <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-2">
                {messages.map((m) => {
                  const mine = m.sender_id === user?.id;
                  return (
                    <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[70%] rounded-2xl px-3 py-2 text-sm ${mine ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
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
                <Button size="icon" variant="ghost" onClick={() => fileRef.current?.click()}><ImageIcon className="h-4 w-4" /></Button>
                <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), send())} placeholder="Mensagem..." />
                <Button onClick={() => send()}><Send className="h-4 w-4" /></Button>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
