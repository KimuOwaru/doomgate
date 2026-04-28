import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import {
  getSiteSettings, updateSiteSettings,
  listCategories, createCategory, deleteCategory,
  listProducts, upsertProduct, deleteProduct,
  listSalaries, upsertSalary, deleteSalary, listUsers, listUserGroups,
  PRODUCT_EQUIP_SLOTS, type ProductEquipSlot,
} from "@/lib/api.functions";
import { PRODUCT_SLOT_LABELS } from "@/lib/equip";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ImageUploader } from "@/components/ImageUploader";
import { toast } from "sonner";
import { Trash2, Edit, Plus } from "lucide-react";

export const Route = createFileRoute("/admin")({ component: AdminPage });

type Cat = { id: string; name: string; is_default: boolean };
type Prod = {
  id: string; name: string; description: string | null; price: number; image_url: string | null;
  image_size: string; stock_enabled: boolean; stock: number | null; expiry_days: number | null;
  category_id: string | null; categories?: { name: string } | null;
  item_type: "normal" | "equipment"; equip_slot: ProductEquipSlot | null;
};
type Salary = {
  id: string; user_id: string | null; group_id: string | null;
  amount: number; interval_days: number; active: boolean;
  profiles?: { username: string } | null;
  user_groups?: { name: string } | null;
};
type User = { id: string; username: string };
type UGroup = { id: string; name: string };

function AdminPage() {
  const { user } = useAuth();
  const router = useRouter();
  useEffect(() => { if (user && !user.isAdmin) router.navigate({ to: "/" }); }, [user, router]);

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold text-gradient">Painel Admin</h1>
      <Tabs defaultValue="branding">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="branding">Marca</TabsTrigger>
          <TabsTrigger value="cats">Categorias</TabsTrigger>
          <TabsTrigger value="prods">Produtos</TabsTrigger>
          <TabsTrigger value="sal">Salários</TabsTrigger>
        </TabsList>
        <TabsContent value="branding"><BrandingTab /></TabsContent>
        <TabsContent value="cats"><CategoriesTab /></TabsContent>
        <TabsContent value="prods"><ProductsTab /></TabsContent>
        <TabsContent value="sal"><SalariesTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function BrandingTab() {
  const [name, setName] = useState("");
  const [logo, setLogo] = useState<string | null>(null);
  const [guildId, setGuildId] = useState("");
  useEffect(() => { getSiteSettings().then((s) => {
    setName(s.site_name);
    setLogo(s.logo_url);
    setGuildId((s as { bloxlink_guild_id?: string | null }).bloxlink_guild_id ?? "");
  }); }, []);
  async function save() {
    try {
      await updateSiteSettings({ data: { site_name: name, logo_url: logo, bloxlink_guild_id: guildId.trim() || null } });
      toast.success("Salvo");
      setTimeout(() => location.reload(), 500);
    }
    catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }
  return (
    <Card className="p-5 space-y-4 max-w-xl">
      <div><Label>Nome do site</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <ImageUploader value={logo} onChange={setLogo} label="Logo" />
      <div>
        <Label>Discord Guild ID (Bloxlink)</Label>
        <Input value={guildId} onChange={(e) => setGuildId(e.target.value)} placeholder="ex: 1445106815728881898" inputMode="numeric" />
        <p className="text-xs text-muted-foreground mt-1">Servidor usado pra verificar contas via Bloxlink. Se vazio, usa só o endpoint global.</p>
      </div>
      <Button onClick={save}>Salvar</Button>
    </Card>
  );
}


function CategoriesTab() {
  const [cats, setCats] = useState<Cat[]>([]);
  const [name, setName] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  async function reload() { setCats(await listCategories() as Cat[]); }
  useEffect(() => { void reload(); }, []);
  async function add() {
    if (!name.trim()) return;
    try { await createCategory({ data: { name, is_default: isDefault } }); setName(""); setIsDefault(false); await reload(); }
    catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }
  return (
    <div className="space-y-4 max-w-2xl">
      <Card className="p-4 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-40"><Label>Nome</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="flex items-center gap-2"><Switch checked={isDefault} onCheckedChange={setIsDefault} /><Label>Padrão (todos veem)</Label></div>
        <Button onClick={add}><Plus className="h-4 w-4" /></Button>
      </Card>
      <Card className="divide-y divide-border">
        {cats.map((c) => (
          <div key={c.id} className="p-3 flex items-center justify-between">
            <span>{c.name}{c.is_default && " ★"}</span>
            <Button size="sm" variant="ghost" onClick={async () => { await deleteCategory({ data: { id: c.id } }); await reload(); }}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
      </Card>
    </div>
  );
}

function ProductsTab() {
  const [prods, setProds] = useState<Prod[]>([]);
  const [cats, setCats] = useState<Cat[]>([]);
  const [editing, setEditing] = useState<Partial<Prod> | null>(null);
  async function reload() {
    const [p, c] = await Promise.all([listProducts(), listCategories()]);
    setProds(p as Prod[]); setCats(c as Cat[]);
  }
  useEffect(() => { void reload(); }, []);

  function blank(): Partial<Prod> {
    return { name: "", description: "", price: 0, image_url: null, image_size: "medium", stock_enabled: false, stock: 0, expiry_days: 0, category_id: null, item_type: "normal", equip_slot: null };
  }

  async function save() {
    if (!editing) return;
    try {
      await upsertProduct({ data: {
        id: editing.id,
        name: editing.name ?? "",
        description: editing.description || null,
        price: Number(editing.price) || 0,
        category_id: editing.category_id || null,
        image_url: editing.image_url || null,
        image_size: (editing.image_size ?? "medium") as "small" | "medium" | "large",
        stock_enabled: !!editing.stock_enabled,
        stock: editing.stock_enabled ? Number(editing.stock ?? 0) : null,
        expiry_days: Number(editing.expiry_days) > 0 ? Number(editing.expiry_days) : null,
        item_type: (editing.item_type ?? "normal") as "normal" | "equipment",
        equip_slot: editing.item_type === "equipment" ? (editing.equip_slot ?? null) : null,
      } });
      toast.success("Salvo"); setEditing(null); await reload();
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setEditing(blank())}><Plus className="h-4 w-4 mr-1" /> Novo produto</Button>
      </div>

      {editing && (
        <Card className="p-5 space-y-3">
          <h3 className="font-semibold">{editing.id ? "Editar" : "Novo"} produto</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            <div><Label>Nome</Label><Input value={editing.name ?? ""} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
            <div><Label>Preço</Label><Input type="number" step="0.01" value={editing.price ?? 0} onChange={(e) => setEditing({ ...editing, price: Number(e.target.value) })} /></div>
            <div className="sm:col-span-2"><Label>Descrição</Label><Textarea value={editing.description ?? ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} rows={2} /></div>
            <div>
              <Label>Categoria</Label>
              <Select value={editing.category_id ?? "none"} onValueChange={(v) => setEditing({ ...editing, category_id: v === "none" ? null : v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— sem categoria —</SelectItem>
                  {cats.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Tamanho da imagem</Label>
              <Select value={editing.image_size ?? "medium"} onValueChange={(v) => setEditing({ ...editing, image_size: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="small">Pequena</SelectItem>
                  <SelectItem value="medium">Média</SelectItem>
                  <SelectItem value="large">Grande</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <ImageUploader value={editing.image_url ?? null} onChange={(u) => setEditing({ ...editing, image_url: u })} />
            </div>
            <div className="flex items-center gap-2"><Switch checked={!!editing.stock_enabled} onCheckedChange={(v) => setEditing({ ...editing, stock_enabled: v })} /><Label>Controlar estoque</Label></div>
            {editing.stock_enabled && <div><Label>Estoque</Label><Input type="number" min="0" value={editing.stock ?? 0} onChange={(e) => setEditing({ ...editing, stock: Number(e.target.value) })} /></div>}
            <div><Label>Validade (dias) — 0 = sem validade</Label><Input type="number" min="0" value={editing.expiry_days ?? 0} onChange={(e) => setEditing({ ...editing, expiry_days: Number(e.target.value) })} /></div>
            <div>
              <Label>Tipo do item</Label>
              <Select value={editing.item_type ?? "normal"} onValueChange={(v) => setEditing({ ...editing, item_type: v as "normal" | "equipment", equip_slot: v === "equipment" ? (editing.equip_slot ?? "head") : null })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="normal">Normal</SelectItem>
                  <SelectItem value="equipment">Equipamento</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {editing.item_type === "equipment" && (
              <div>
                <Label>Slot de equipamento</Label>
                <Select value={editing.equip_slot ?? "head"} onValueChange={(v) => setEditing({ ...editing, equip_slot: v as ProductEquipSlot })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PRODUCT_EQUIP_SLOTS.map((s) => <SelectItem key={s} value={s}>{PRODUCT_SLOT_LABELS[s]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <div className="flex gap-2"><Button onClick={save}>Salvar</Button><Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button></div>
        </Card>
      )}

      <Card className="divide-y divide-border">
        {prods.map((p) => (
          <div key={p.id} className="p-3 flex items-center gap-3">
            {p.image_url ? <img src={p.image_url} className="h-10 w-10 rounded object-cover" alt="" /> : <div className="h-10 w-10 rounded bg-muted" />}
            <div className="flex-1 min-w-0">
              <div className="font-medium">{p.name}{p.item_type === "equipment" && p.equip_slot && <span className="ml-2 text-[10px] uppercase tracking-wide bg-primary/15 text-primary rounded px-1.5 py-0.5">{PRODUCT_SLOT_LABELS[p.equip_slot]}</span>}</div>
              <div className="text-xs text-muted-foreground">{p.categories?.name ?? "—"} · 💰 {Number(p.price).toFixed(2)}{p.stock_enabled && ` · estoque ${p.stock}`}{p.expiry_days && ` · ⏳ ${p.expiry_days}d`}</div>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setEditing(p)}><Edit className="h-4 w-4" /></Button>
            <Button size="sm" variant="ghost" onClick={async () => { if (confirm("Apagar?")) { await deleteProduct({ data: { id: p.id } }); await reload(); } }}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
      </Card>
    </div>
  );
}

function SalariesTab() {
  const [list, setList] = useState<Salary[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [groups, setGroups] = useState<UGroup[]>([]);
  const [form, setForm] = useState({ target_kind: "user" as "user" | "group", user_id: "", group_id: "", amount: "", interval_days: "7" });
  async function reload() {
    const [s, u, g] = await Promise.all([listSalaries(), listUsers({ data: {} }), listUserGroups()]);
    setList(s as Salary[]); setUsers(u as User[]); setGroups(g as UGroup[]);
  }
  useEffect(() => { void reload(); }, []);
  async function add() {
    try {
      await upsertSalary({ data: {
        target_kind: form.target_kind,
        user_id: form.target_kind === "user" ? form.user_id : null,
        group_id: form.target_kind === "group" ? form.group_id : null,
        amount: Number(form.amount), interval_days: Number(form.interval_days), active: true,
      } });
      setForm({ target_kind: form.target_kind, user_id: "", group_id: "", amount: "", interval_days: "7" });
      await reload();
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }
  return (
    <div className="space-y-4 max-w-3xl">
      <Card className="p-4 grid sm:grid-cols-4 gap-3 items-end">
        <div>
          <Label>Alvo</Label>
          <Select value={form.target_kind} onValueChange={(v) => setForm({ ...form, target_kind: v as "user" | "group" })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="user">Usuário</SelectItem>
              <SelectItem value="group">Grupo</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="sm:col-span-3">
          {form.target_kind === "user" ? (
            <>
              <Label>Usuário</Label>
              <Select value={form.user_id} onValueChange={(v) => setForm({ ...form, user_id: v })}>
                <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                <SelectContent>{users.map((u) => <SelectItem key={u.id} value={u.id}>@{u.username}</SelectItem>)}</SelectContent>
              </Select>
            </>
          ) : (
            <>
              <Label>Grupo de permissão</Label>
              <Select value={form.group_id} onValueChange={(v) => setForm({ ...form, group_id: v })}>
                <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                <SelectContent>{groups.map((g) => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">Cada membro do grupo recebe o valor.</p>
            </>
          )}
        </div>
        <div><Label>Valor</Label><Input type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
        <div><Label>A cada (dias)</Label><Input type="number" min="1" value={form.interval_days} onChange={(e) => setForm({ ...form, interval_days: e.target.value })} /></div>
        <Button onClick={add} className="sm:col-span-4">Adicionar salário</Button>
      </Card>
      <Card className="divide-y divide-border">
        {list.map((s) => (
          <div key={s.id} className="p-3 flex items-center gap-3">
            <div className="flex-1">
              <div className="font-medium">
                {s.user_id ? `@${s.profiles?.username ?? "?"}` : `🧑\u200d🤝\u200d🧑 ${s.user_groups?.name ?? "grupo"}`}
              </div>
              <div className="text-xs text-muted-foreground">💰 {Number(s.amount).toFixed(2)} a cada {s.interval_days}d {s.active ? "" : "(inativo)"}</div>
            </div>
            <Switch checked={s.active} onCheckedChange={async (v) => {
              await upsertSalary({ data: {
                id: s.id,
                target_kind: s.user_id ? "user" : "group",
                user_id: s.user_id, group_id: s.group_id,
                amount: s.amount, interval_days: s.interval_days, active: v,
              } });
              await reload();
            }} />
            <Button size="sm" variant="ghost" onClick={async () => { await deleteSalary({ data: { id: s.id } }); await reload(); }}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
      </Card>
    </div>
  );
}
