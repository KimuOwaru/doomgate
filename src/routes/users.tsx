import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import {
  listUsers, setUserRole, adminAdjustCredits, listInventory, adminAdjustInventory,
  listProducts, listCategories, listUserGroups, upsertUserGroup, deleteUserGroup,
  setUserGroupMembership, getUserMemberships,
  adminCreateUser, adminUpdateUser, adminSetPassword,
  listEquipped, type EquipSlot,
} from "@/lib/api.functions";
import { exportUserHistory } from "@/lib/history.functions";
import { SLOT_LABELS } from "@/lib/equip";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Search, Trash2, Plus, ShieldCheck, Package, KeyRound, UserPlus, Save, Download } from "lucide-react";

async function downloadHistory(userId: string) {
  try {
    const r = await exportUserHistory({ data: { user_id: userId } });
    const blob = new Blob([r.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = r.filename; document.body.appendChild(a); a.click();
    a.remove(); URL.revokeObjectURL(url);
  } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
}

export const Route = createFileRoute("/users")({ component: UsersPage });

type U = { id: string; username: string; display_name: string | null; credits: number; account_type: string; roblox_username: string | null; roblox_bank: string | null };
type Cat = { id: string; name: string };
type Prod = { id: string; name: string };
type Group = { id: string; name: string; allowed_category_ids: string[]; manage_category_ids: string[]; can_chat: boolean; can_buy: boolean };
type Inv = { id: string; quantity: number; expires_at: string | null; products: { name: string } | null };
type Equipped = { id: string; slot: EquipSlot; expires_at: string | null; products: { name: string; image_url: string | null } | null };

function UsersPage() {
  const { user } = useAuth();
  const router = useRouter();
  useEffect(() => { if (user && !user.isAdmin) router.navigate({ to: "/" }); }, [user, router]);

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold text-gradient">Usuários & Permissões</h1>
      <Tabs defaultValue="users">
        <TabsList>
          <TabsTrigger value="users">Usuários</TabsTrigger>
          <TabsTrigger value="groups">Grupos de permissão</TabsTrigger>
        </TabsList>
        <TabsContent value="users"><UsersTab /></TabsContent>
        <TabsContent value="groups"><GroupsTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function UsersTab() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState<U[]>([]);
  const [selected, setSelected] = useState<U | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [memberships, setMemberships] = useState<string[]>([]);
  const [inv, setInv] = useState<Inv[]>([]);
  const [equipped, setEquipped] = useState<Equipped[]>([]);
  const [prods, setProds] = useState<Prod[]>([]);
  const [adj, setAdj] = useState({ product: "", delta: "" });
  const [creditDelta, setCreditDelta] = useState("");
  const [pwd, setPwd] = useState("");
  const [editForm, setEditForm] = useState<{ account_type: string; roblox_username: string; roblox_bank: string; display_name: string }>({ account_type: "personal", roblox_username: "", roblox_bank: "", display_name: "" });
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ username: "", password: "", account_type: "personal", roblox_username: "", roblox_bank: "", credits: "0" });

  async function reload() { setUsers(await listUsers({ data: { search } }) as U[]); }
  useEffect(() => { void reload(); }, [search]);
  useEffect(() => { listUserGroups().then((g) => setGroups(g as Group[])); listProducts().then((p) => setProds(p as Prod[])); }, []);

  async function pick(u: U) {
    setSelected(u);
    setEditForm({ account_type: u.account_type, roblox_username: u.roblox_username ?? "", roblox_bank: u.roblox_bank ?? "", display_name: u.display_name ?? "" });
    setPwd("");
    const [m, i, eq] = await Promise.all([
      getUserMemberships({ data: { user_id: u.id } }),
      listInventory({ data: { user_id: u.id } }),
      listEquipped({ data: { user_id: u.id } }),
    ]);
    setMemberships(m as string[]); setInv(i as Inv[]); setEquipped(eq as Equipped[]);
  }

  async function adjustCredits() {
    if (!selected) return;
    try { const r = await adminAdjustCredits({ data: { user_id: selected.id, delta: Number(creditDelta) } });
      toast.success("Saldo atualizado"); setCreditDelta(""); setSelected({ ...selected, credits: r.credits }); await reload();
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }
  async function adjustInv() {
    if (!selected || !adj.product || !adj.delta) return;
    try { await adminAdjustInventory({ data: { user_id: selected.id, product_id: adj.product, delta: Number(adj.delta) } });
      toast.success("Inventário atualizado"); setAdj({ product: "", delta: "" });
      setInv(await listInventory({ data: { user_id: selected.id } }) as Inv[]);
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }
  async function toggleGroup(gid: string, has: boolean) {
    if (!selected) return;
    await setUserGroupMembership({ data: { user_id: selected.id, group_id: gid, member: !has } });
    setMemberships(await getUserMemberships({ data: { user_id: selected.id } }) as string[]);
  }
  async function saveEdit() {
    if (!selected) return;
    try {
      await adminUpdateUser({ data: {
        user_id: selected.id,
        account_type: editForm.account_type as "personal" | "corporate",
        roblox_username: editForm.roblox_username || null,
        roblox_bank: editForm.roblox_bank || null,
        display_name: editForm.display_name || null,
      } });
      toast.success("Conta atualizada");
      setSelected({ ...selected, account_type: editForm.account_type, roblox_username: editForm.roblox_username || null, roblox_bank: editForm.roblox_bank || null, display_name: editForm.display_name || null });
      await reload();
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }
  async function changePwd() {
    if (!selected || pwd.length < 4) { toast.error("Senha mínima de 4 caracteres"); return; }
    try { await adminSetPassword({ data: { user_id: selected.id, password: pwd } }); toast.success("Senha alterada"); setPwd(""); }
    catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }
  async function createUser() {
    try {
      const r = await adminCreateUser({ data: {
        username: createForm.username,
        password: createForm.password,
        account_type: createForm.account_type as "personal" | "corporate",
        roblox_username: createForm.roblox_username || null,
        roblox_bank: createForm.roblox_bank || null,
        credits: Number(createForm.credits) || 0,
      } });
      toast.success("Usuário criado");
      setShowCreate(false);
      setCreateForm({ username: "", password: "", account_type: "personal", roblox_username: "", roblox_bank: "", credits: "0" });
      await reload();
      const fresh = (await listUsers({ data: { search: createForm.username } })) as U[];
      const created = fresh.find((u) => u.id === r.id);
      if (created) await pick(created);
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }

  return (
    <div className="grid lg:grid-cols-[340px_1fr] gap-4">
      <Card className="p-3 space-y-2">
        <Button onClick={() => setShowCreate((v) => !v)} className="w-full" size="sm">
          <UserPlus className="h-4 w-4 mr-1" /> {showCreate ? "Cancelar" : "Criar usuário"}
        </Button>
        {showCreate && (
          <div className="space-y-2 border border-border rounded-lg p-2">
            <div><Label className="text-xs">Usuário</Label><Input value={createForm.username} onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })} placeholder="login_name" /></div>
            <div><Label className="text-xs">Senha</Label><Input type="password" value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} /></div>
            <div>
              <Label className="text-xs">Tipo</Label>
              <Select value={createForm.account_type} onValueChange={(v) => setCreateForm({ ...createForm, account_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="personal">Pessoal</SelectItem>
                  <SelectItem value="corporate">Corporativa</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {createForm.account_type === "personal" ? (
              <div><Label className="text-xs">Nick Roblox</Label><Input value={createForm.roblox_username} onChange={(e) => setCreateForm({ ...createForm, roblox_username: e.target.value })} placeholder="opcional" /></div>
            ) : (
              <div><Label className="text-xs">Nome do Bank (Roblox)</Label><Input value={createForm.roblox_bank} onChange={(e) => setCreateForm({ ...createForm, roblox_bank: e.target.value })} placeholder="opcional" /></div>
            )}
            <div><Label className="text-xs">Saldo inicial</Label><Input type="number" step="0.01" value={createForm.credits} onChange={(e) => setCreateForm({ ...createForm, credits: e.target.value })} /></div>
            <Button size="sm" className="w-full" onClick={createUser}>Criar</Button>
          </div>
        )}
        <div className="flex gap-2">
          <Search className="h-4 w-4 mt-2.5 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Pesquisar @user" />
        </div>
        <div className="max-h-[60vh] overflow-y-auto divide-y divide-border">
          {users.map((u) => (
            <button key={u.id} onClick={() => pick(u)} className={`w-full text-left p-2 hover:bg-accent rounded ${selected?.id === u.id ? "bg-accent" : ""}`}>
              <div className="font-medium">@{u.username}</div>
              <div className="text-xs text-muted-foreground">💰 {Number(u.credits).toFixed(2)} · {u.account_type}</div>
            </button>
          ))}
        </div>
      </Card>

      {selected ? (
        <div className="space-y-4">
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-lg font-semibold">@{selected.username}</div>
                <div className="text-xs text-muted-foreground">{selected.account_type}{selected.account_type === "personal" && selected.roblox_username && ` · roblox: ${selected.roblox_username}`}{selected.account_type === "corporate" && selected.roblox_bank && ` · bank: ${selected.roblox_bank}`}</div>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => downloadHistory(selected.id)} title="Baixar histórico (.txt)">
                  <Download className="h-4 w-4 mr-1" /> Histórico
                </Button>
                <Badge variant="secondary">💰 {Number(selected.credits).toFixed(2)}</Badge>
              </div>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1"><Label>Ajustar saldo (+/-)</Label><Input type="number" step="0.01" value={creditDelta} onChange={(e) => setCreditDelta(e.target.value)} /></div>
              <Button onClick={adjustCredits}>Aplicar</Button>
            </div>
            {user?.username === "admin" && (
              <Button variant="outline" onClick={async () => {
                try { await setUserRole({ data: { user_id: selected.id, role: "admin", grant: true } }); toast.success("Tornado admin"); }
                catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
              }}><ShieldCheck className="h-4 w-4 mr-1" /> Conceder admin</Button>
            )}
          </Card>

          <Card className="p-4 space-y-3">
            <h3 className="font-semibold">Editar conta</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label>Tipo de conta</Label>
                <Select value={editForm.account_type} onValueChange={(v) => setEditForm({ ...editForm, account_type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="personal">Pessoal</SelectItem>
                    <SelectItem value="corporate">Corporativa</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {editForm.account_type === "personal" ? (
                <div><Label>Nick Roblox</Label><Input value={editForm.roblox_username} onChange={(e) => setEditForm({ ...editForm, roblox_username: e.target.value })} placeholder="opcional" /></div>
              ) : (
                <div><Label>Nome do Bank (Roblox)</Label><Input value={editForm.roblox_bank} onChange={(e) => setEditForm({ ...editForm, roblox_bank: e.target.value })} placeholder="opcional" /></div>
              )}
              <div className="sm:col-span-2"><Label>Nome de exibição</Label><Input value={editForm.display_name} onChange={(e) => setEditForm({ ...editForm, display_name: e.target.value })} /></div>
            </div>
            <Button onClick={saveEdit} size="sm"><Save className="h-4 w-4 mr-1" /> Salvar conta</Button>
          </Card>

          <Card className="p-4 space-y-3">
            <h3 className="font-semibold flex items-center gap-2"><KeyRound className="h-4 w-4" /> Alterar senha</h3>
            <div className="flex items-end gap-2">
              <div className="flex-1"><Label>Nova senha</Label><Input type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} /></div>
              <Button onClick={changePwd}>Aplicar</Button>
            </div>
          </Card>

          <Card className="p-4 space-y-3">
            <h3 className="font-semibold flex items-center gap-2"><Package className="h-4 w-4" /> Inventário</h3>
            <div className="grid sm:grid-cols-3 gap-2 items-end">
              <div className="sm:col-span-2">
                <Label>Produto</Label>
                <Select value={adj.product} onValueChange={(v) => setAdj({ ...adj, product: v })}>
                  <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>{prods.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label>Delta (+/-)</Label><Input type="number" value={adj.delta} onChange={(e) => setAdj({ ...adj, delta: e.target.value })} /></div>
              <Button onClick={adjustInv} className="sm:col-span-3"><Plus className="h-4 w-4 mr-1" /> Aplicar</Button>
            </div>
            <div className="text-sm divide-y divide-border max-h-60 overflow-y-auto">
              {inv.map((r) => (
                <div key={r.id} className="py-2 flex justify-between"><span>{r.products?.name}</span><span className="text-muted-foreground">x{r.quantity}{r.expires_at ? " ⏳" : ""}</span></div>
              ))}
              {inv.length === 0 && <div className="py-3 text-muted-foreground text-center">Vazio</div>}
            </div>
          </Card>

          <Card className="p-4 space-y-3">
            <h3 className="font-semibold flex items-center gap-2"><Package className="h-4 w-4" /> Itens equipados</h3>
            {equipped.length === 0 ? (
              <div className="text-sm text-muted-foreground">Nada equipado</div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {equipped.map((e) => (
                  <div key={e.id} className="flex items-center gap-2 border border-border rounded p-2">
                    {e.products?.image_url
                      ? <img src={e.products.image_url} alt="" className="h-10 w-10 rounded object-cover" />
                      : <div className="h-10 w-10 rounded bg-muted" />}
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{e.products?.name}</div>
                      <div className="text-[10px] text-muted-foreground">{SLOT_LABELS[e.slot]}{e.expires_at ? " ⏳" : ""}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-4 space-y-3">
            <h3 className="font-semibold">Grupos de permissão</h3>
            {groups.map((g) => {
              const has = memberships.includes(g.id);
              return (
                <label key={g.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={has} onCheckedChange={() => toggleGroup(g.id, has)} />
                  {g.name}
                </label>
              );
            })}
            {groups.length === 0 && <div className="text-sm text-muted-foreground">Crie grupos na aba "Grupos de permissão"</div>}
          </Card>
        </div>
      ) : <Card className="p-12 text-center text-muted-foreground">Selecione um usuário</Card>}
    </div>
  );
}

function GroupsTab() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [cats, setCats] = useState<Cat[]>([]);
  const [editing, setEditing] = useState<Partial<Group> | null>(null);

  async function reload() {
    const [g, c] = await Promise.all([listUserGroups(), listCategories()]);
    setGroups(g as Group[]); setCats(c as Cat[]);
  }
  useEffect(() => { void reload(); }, []);

  async function save() {
    if (!editing) return;
    try {
      await upsertUserGroup({ data: {
        id: editing.id,
        name: editing.name ?? "",
        allowed_category_ids: editing.allowed_category_ids ?? [],
        manage_category_ids: editing.manage_category_ids ?? [],
        can_chat: editing.can_chat ?? true,
        can_buy: editing.can_buy ?? true,
      } });
      setEditing(null); await reload(); toast.success("Salvo");
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }

  function toggle(arr: string[] = [], id: string) { return arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]; }

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex justify-end"><Button onClick={() => setEditing({ name: "", allowed_category_ids: [], manage_category_ids: [], can_chat: true, can_buy: true })}><Plus className="h-4 w-4 mr-1" /> Novo grupo</Button></div>

      {editing && (
        <Card className="p-5 space-y-3">
          <div><Label>Nome</Label><Input value={editing.name ?? ""} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
          <div className="flex gap-4">
            <label className="flex items-center gap-2"><Switch checked={editing.can_buy ?? true} onCheckedChange={(v) => setEditing({ ...editing, can_buy: v })} /> Comprar</label>
            <label className="flex items-center gap-2"><Switch checked={editing.can_chat ?? true} onCheckedChange={(v) => setEditing({ ...editing, can_chat: v })} /> Chat</label>
          </div>
          <div>
            <Label>Categorias visíveis</Label>
            <div className="grid sm:grid-cols-2 gap-1 mt-1">
              {cats.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={editing.allowed_category_ids?.includes(c.id) ?? false} onCheckedChange={() => setEditing({ ...editing, allowed_category_ids: toggle(editing.allowed_category_ids, c.id) })} />
                  {c.name}
                </label>
              ))}
            </div>
          </div>
          <div>
            <Label>Pode criar produtos nas categorias</Label>
            <div className="grid sm:grid-cols-2 gap-1 mt-1">
              {cats.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={editing.manage_category_ids?.includes(c.id) ?? false} onCheckedChange={() => setEditing({ ...editing, manage_category_ids: toggle(editing.manage_category_ids, c.id) })} />
                  {c.name}
                </label>
              ))}
            </div>
          </div>
          <div className="flex gap-2"><Button onClick={save}>Salvar</Button><Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button></div>
        </Card>
      )}

      <Card className="divide-y divide-border">
        {groups.map((g) => (
          <div key={g.id} className="p-3 flex items-center justify-between">
            <div>
              <div className="font-medium">{g.name}</div>
              <div className="text-xs text-muted-foreground">{g.allowed_category_ids.length} categorias visíveis · {g.manage_category_ids.length} gerenciáveis</div>
            </div>
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => setEditing(g)}>Editar</Button>
              <Button size="sm" variant="ghost" onClick={async () => { if (confirm("Apagar?")) { await deleteUserGroup({ data: { id: g.id } }); await reload(); } }}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}
