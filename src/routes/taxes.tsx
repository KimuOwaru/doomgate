import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  myTaxCharges, payTax, isTaxManager, listTaxes, upsertTax, deleteTax,
  listOverdueCharges, listAllUsernames,
} from "@/lib/taxes.functions";
import { exportUserHistory, findProfileIdByUsername } from "@/lib/history.functions";
import { listUserGroups } from "@/lib/api.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { ImageUploader } from "@/components/ImageUploader";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { Trash2, Edit, Plus, AlertTriangle, CheckCircle2, Clock } from "lucide-react";

export const Route = createFileRoute("/taxes")({ component: TaxesPage });

type Charge = {
  id: string; tax_id: string; amount: number; status: string;
  due_at: string; issued_at: string; paid_at: string | null;
  tax_definitions?: { name: string; description: string | null; image_url: string | null } | null;
  profiles?: { username: string; display_name: string | null } | null;
};
type TaxDef = {
  id: string; name: string; description: string | null; image_url: string | null;
  amount: number; interval_days: number; due_days: number; active: boolean;
};
type Target = { id: string; tax_id: string; group_id: string | null; user_id: string | null;
  group?: { name: string } | null; user?: { username: string } | null };
type Group = { id: string; name: string };

function TaxesPage() {
  const { refresh } = useAuth();
  const [isManager, setIsManager] = useState(false);
  const [charges, setCharges] = useState<Charge[]>([]);

  async function reload() {
    const [m, c] = await Promise.all([isTaxManager(), myTaxCharges()]);
    setIsManager(!!m);
    setCharges(c as Charge[]);
  }
  useEffect(() => { void reload(); }, []);

  async function pay(id: string) {
    try {
      await payTax({ data: { charge_id: id } });
      toast.success("Pago");
      await refresh(); await reload();
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gradient">Impostos</h1>
        <p className="text-muted-foreground text-sm">Cobranças automáticas. Pague antes do vencimento para evitar atrasos.</p>
      </div>

      <Tabs defaultValue="mine">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="mine">Minhas cobranças</TabsTrigger>
          {isManager && <TabsTrigger value="manage">Gerenciar impostos</TabsTrigger>}
          {isManager && <TabsTrigger value="overdue">Atrasados (todos)</TabsTrigger>}
        </TabsList>

        <TabsContent value="mine">
          <Card className="divide-y divide-border">
            {charges.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">Nenhuma cobrança no momento</div>
            ) : charges.map((c) => {
              const overdue = c.status === "overdue";
              const paid = c.status === "paid";
              return (
                <div key={c.id} className={`p-3 flex items-center gap-3 ${overdue ? "bg-destructive/5" : ""}`}>
                  {c.tax_definitions?.image_url
                    ? <img src={c.tax_definitions.image_url} className="h-10 w-10 rounded object-cover" alt="" />
                    : <div className="h-10 w-10 rounded bg-muted grid place-items-center"><AlertTriangle className="h-4 w-4 opacity-40" /></div>}
                  <div className="flex-1 min-w-0">
                    <div className="font-medium flex items-center gap-2 flex-wrap">
                      {c.tax_definitions?.name ?? "Imposto"}
                      {overdue && <Badge variant="destructive" className="text-[10px]">ATRASADO</Badge>}
                      {paid && <Badge className="text-[10px] bg-success/20 text-success border-success/30">PAGO</Badge>}
                      {!overdue && !paid && <Badge variant="outline" className="text-[10px]">PENDENTE</Badge>}
                    </div>
                    {c.tax_definitions?.description && <div className="text-xs text-muted-foreground line-clamp-1">{c.tax_definitions.description}</div>}
                    <div className="text-[10px] text-muted-foreground flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      Vence: {new Date(c.due_at).toLocaleString()}
                    </div>
                  </div>
                  <div className="text-right space-y-1">
                    <div className={`font-bold ${overdue ? "text-destructive" : ""}`}>💰 {Number(c.amount).toFixed(2)}</div>
                    {!paid && (
                      <Button size="sm" onClick={() => pay(c.id)} variant={overdue ? "destructive" : "default"}>
                        Pagar
                      </Button>
                    )}
                    {paid && <CheckCircle2 className="h-5 w-5 text-success ml-auto" />}
                  </div>
                </div>
              );
            })}
          </Card>
        </TabsContent>

        {isManager && <TabsContent value="manage"><ManageTab /></TabsContent>}
        {isManager && <TabsContent value="overdue"><OverdueTab /></TabsContent>}
      </Tabs>
    </div>
  );
}

function ManageTab() {
  const [defs, setDefs] = useState<TaxDef[]>([]);
  const [targets, setTargets] = useState<Target[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [usernames, setUsernames] = useState<string[]>([]);
  const [editing, setEditing] = useState<(Partial<TaxDef> & { group_target_ids: string[]; username_targets: string[] }) | null>(null);

  async function reload() {
    const [{ defs, targets }, g, u] = await Promise.all([listTaxes(), listUserGroups(), listAllUsernames()]);
    setDefs(defs as TaxDef[]); setTargets(targets as Target[]);
    setGroups(g as Group[]); setUsernames(u as string[]);
  }
  useEffect(() => { void reload(); }, []);

  function blank() {
    return { name: "", description: "", image_url: null, amount: 0, interval_days: 7, due_days: 3, active: true, group_target_ids: [], username_targets: [] };
  }

  function startEdit(d: TaxDef) {
    const ts = targets.filter((t) => t.tax_id === d.id);
    setEditing({
      ...d,
      group_target_ids: ts.filter((t) => t.group_id).map((t) => t.group_id as string),
      username_targets: ts.filter((t) => t.user?.username).map((t) => t.user!.username),
    });
  }

  async function save() {
    if (!editing) return;
    try {
      await upsertTax({ data: {
        id: editing.id,
        name: editing.name ?? "",
        description: editing.description ?? "",
        image_url: editing.image_url ?? null,
        amount: Number(editing.amount) || 0,
        interval_days: Number(editing.interval_days) || 1,
        due_days: Number(editing.due_days) || 1,
        active: editing.active ?? true,
        group_target_ids: editing.group_target_ids,
        username_targets: editing.username_targets,
      } });
      toast.success("Salvo"); setEditing(null); await reload();
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }

  function toggleGroup(id: string) {
    if (!editing) return;
    const has = editing.group_target_ids.includes(id);
    setEditing({ ...editing, group_target_ids: has ? editing.group_target_ids.filter((x) => x !== id) : [...editing.group_target_ids, id] });
  }
  function toggleUser(u: string) {
    if (!editing) return;
    const has = editing.username_targets.includes(u);
    setEditing({ ...editing, username_targets: has ? editing.username_targets.filter((x) => x !== u) : [...editing.username_targets, u] });
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setEditing(blank())}><Plus className="h-4 w-4 mr-1" /> Novo imposto</Button>
      </div>

      {editing && (
        <Card className="p-5 space-y-3">
          <h3 className="font-semibold">{editing.id ? "Editar" : "Novo"} imposto</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            <div><Label>Nome</Label><Input value={editing.name ?? ""} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
            <div><Label>Valor</Label><Input type="number" step="0.01" value={editing.amount ?? 0} onChange={(e) => setEditing({ ...editing, amount: Number(e.target.value) })} /></div>
            <div><Label>Intervalo (dias entre cobranças)</Label><Input type="number" min="1" value={editing.interval_days ?? 7} onChange={(e) => setEditing({ ...editing, interval_days: Number(e.target.value) })} /></div>
            <div><Label>Dias para vencer</Label><Input type="number" min="1" value={editing.due_days ?? 3} onChange={(e) => setEditing({ ...editing, due_days: Number(e.target.value) })} /></div>
            <div className="sm:col-span-2"><Label>Descrição</Label><Textarea rows={2} value={editing.description ?? ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></div>
            <div className="sm:col-span-2">
              <ImageUploader value={editing.image_url ?? null} onChange={(u) => setEditing({ ...editing, image_url: u })} label="Imagem do imposto" />
            </div>
            <div className="flex items-center gap-2"><Switch checked={!!editing.active} onCheckedChange={(v) => setEditing({ ...editing, active: v })} /><Label>Ativo</Label></div>
          </div>

          <div>
            <Label>Aplica a grupos</Label>
            <div className="flex flex-wrap gap-2 mt-1">
              {groups.length === 0 && <span className="text-xs text-muted-foreground">Nenhum grupo cadastrado</span>}
              {groups.map((g) => (
                <Badge key={g.id} variant={editing.group_target_ids.includes(g.id) ? "default" : "outline"}
                  className="cursor-pointer" onClick={() => toggleGroup(g.id)}>{g.name}</Badge>
              ))}
            </div>
          </div>

          <div>
            <Label>Aplica a usuários específicos</Label>
            <div className="flex flex-wrap gap-1 mt-1 max-h-40 overflow-auto p-2 border border-border rounded-md">
              {usernames.map((u) => (
                <Badge key={u} variant={editing.username_targets.includes(u) ? "default" : "outline"}
                  className="cursor-pointer text-xs" onClick={() => toggleUser(u)}>@{u}</Badge>
              ))}
            </div>
          </div>

          <div className="flex gap-2"><Button onClick={save}>Salvar</Button><Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button></div>
        </Card>
      )}

      <Card className="divide-y divide-border">
        {defs.map((d) => {
          const ts = targets.filter((t) => t.tax_id === d.id);
          return (
            <div key={d.id} className="p-3 flex items-center gap-3">
              {d.image_url ? <img src={d.image_url} className="h-10 w-10 rounded object-cover" alt="" /> : <div className="h-10 w-10 rounded bg-muted" />}
              <div className="flex-1 min-w-0">
                <div className="font-medium">{d.name} {!d.active && <Badge variant="outline" className="text-[10px]">inativo</Badge>}</div>
                <div className="text-xs text-muted-foreground">💰 {Number(d.amount).toFixed(2)} · a cada {d.interval_days}d · vence em {d.due_days}d</div>
                <div className="text-[10px] text-muted-foreground truncate">
                  Alvos: {ts.length === 0 ? "nenhum" : ts.map((t) => t.group?.name ? `[${t.group.name}]` : `@${t.user?.username}`).join(", ")}
                </div>
              </div>
              <Button size="sm" variant="ghost" onClick={() => startEdit(d)}><Edit className="h-4 w-4" /></Button>
              <Button size="sm" variant="ghost" onClick={async () => {
                if (confirm("Apagar imposto e todas as cobranças?")) {
                  await deleteTax({ data: { id: d.id } }); await reload();
                }
              }}><Trash2 className="h-4 w-4" /></Button>
            </div>
          );
        })}
      </Card>
    </div>
  );
}

function OverdueTab() {
  const [list, setList] = useState<Charge[]>([]);
  const [query, setQuery] = useState("");
  const [usernames, setUsernames] = useState<string[]>([]);
  useEffect(() => { listOverdueCharges().then((r) => setList(r as Charge[])); }, []);
  useEffect(() => { listAllUsernames().then((r) => setUsernames(r as string[])); }, []);

  async function downloadByUsername() {
    const u = query.trim().toLowerCase();
    if (!u) return;
    try {
      const { findProfileIdByUsername } = await import("@/lib/history.functions");
      const id = await findProfileIdByUsername({ data: { username: u } });
      if (!id) { toast.error("Usuário não encontrado"); return; }
      const { exportUserHistory } = await import("@/lib/history.functions");
      const r = await exportUserHistory({ data: { user_id: id } });
      const blob = new Blob([r.content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = r.filename; document.body.appendChild(a); a.click();
      a.remove(); URL.revokeObjectURL(url);
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }

  return (
    <div className="space-y-3">
      <Card className="p-3 flex flex-col sm:flex-row gap-2 sm:items-end">
        <div className="flex-1">
          <Label className="text-xs">Baixar histórico de movimentação (.txt)</Label>
          <Input list="usernames-list" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="@usuario" />
          <datalist id="usernames-list">
            {usernames.map((u) => <option key={u} value={u} />)}
          </datalist>
        </div>
        <Button onClick={downloadByUsername}>Baixar</Button>
      </Card>
      <Card className="divide-y divide-border">
        {list.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">Nenhum imposto atrasado 🎉</div>
        ) : list.map((c) => (
          <div key={c.id} className="p-3 flex items-center gap-3 bg-destructive/5">
            <AlertTriangle className="h-5 w-5 text-destructive shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="font-medium">{c.tax_definitions?.name} — @{c.profiles?.username}</div>
              <div className="text-xs text-muted-foreground">Venceu em {new Date(c.due_at).toLocaleString()}</div>
            </div>
            <div className="text-destructive font-bold">💰 {Number(c.amount).toFixed(2)}</div>
          </div>
        ))}
      </Card>
    </div>
  );
}
