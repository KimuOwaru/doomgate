import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, useCallback } from "react";
import {
  createTradeRequest, respondTradeRequest, cancelTrade, addTradeOffer,
  removeTradeOffer, setTradeAccept, tickTrade, getTrade, listTrades,
} from "@/lib/trades.functions";
import { listInventory } from "@/lib/api.functions";
import { useAuth } from "@/lib/auth-context";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { ArrowLeftRight, Check, X, Plus, Trash2 } from "lucide-react";

export const Route = createFileRoute("/trades")({ component: TradesPage });

type TradeRow = {
  id: string; status: string; initiator_id: string; partner_id: string;
  initiator_accepted: boolean; partner_accepted: boolean; locked_at: string | null;
  created_at: string; note: string | null;
  initiator?: { username: string } | null;
  partner?: { username: string } | null;
};
type Offer = {
  id: string; user_id: string; kind: string; amount: number | null;
  inventory_id: string | null; product_id: string | null; quantity: number | null;
  expires_at: string | null; products?: { name: string; image_url: string | null } | null;
};
type Profile = { id: string; username: string; display_name: string | null; avatar_url: string | null; credits: number };
type InvRow = { id: string; quantity: number; expires_at: string | null; products: { name: string; image_url: string | null } | null };

function TradesPage() {
  const { user, refresh } = useAuth();
  const [list, setList] = useState<TradeRow[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [newTo, setNewTo] = useState("");
  const [newNote, setNewNote] = useState("");

  const reload = useCallback(async () => setList(await listTrades() as TradeRow[]), []);
  useEffect(() => { void reload(); const t = setInterval(reload, 3000); return () => clearInterval(t); }, [reload]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    try {
      const r = await createTradeRequest({ data: { to_username: newTo, note: newNote || undefined } });
      toast.success("Pedido enviado");
      setNewTo(""); setNewNote("");
      await reload();
      if (r?.id) setOpen(r.id);
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }

  async function respond(id: string, accept: boolean) {
    try {
      await respondTradeRequest({ data: { id, accept } });
      await reload();
      if (accept) setOpen(id);
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }

  async function cancel(id: string) {
    try { await cancelTrade({ data: { id } }); await reload(); await refresh(); }
    catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }

  const incoming = list.filter((t) => t.status === "pending" && t.partner_id === user?.id);
  const outgoing = list.filter((t) => t.status === "pending" && t.initiator_id === user?.id);
  const active = list.filter((t) => t.status === "accepted" || t.status === "locked");
  const history = list.filter((t) => ["completed", "cancelled", "declined", "expired"].includes(t.status));

  function otherName(t: TradeRow) {
    return t.initiator_id === user?.id ? t.partner?.username : t.initiator?.username;
  }

  function row(t: TradeRow, actions: React.ReactNode) {
    return (
      <div key={t.id} className="p-3 flex items-center gap-3">
        <ArrowLeftRight className="h-4 w-4 text-muted-foreground shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="font-medium">@{otherName(t)}</div>
          <div className="text-xs text-muted-foreground">
            <Badge variant="outline" className="text-[10px] mr-1">{t.status}</Badge>
            {new Date(t.created_at).toLocaleString()}{t.note && ` • ${t.note}`}
          </div>
        </div>
        {actions}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gradient">Trocas</h1>
        <p className="text-muted-foreground text-sm">Negocie itens e dinheiro com outros usuários. Ambos confirmam e a troca é executada após 10s.</p>
      </div>

      <Card className="p-4">
        <form onSubmit={send} className="grid sm:grid-cols-3 gap-3 items-end">
          <div><Label>Enviar pedido para</Label><Input value={newTo} onChange={(e) => setNewTo(e.target.value)} placeholder="@usuario" required /></div>
          <div className="sm:col-span-1"><Label>Nota (opcional)</Label><Input value={newNote} onChange={(e) => setNewNote(e.target.value)} /></div>
          <Button type="submit"><Plus className="h-4 w-4 mr-1" /> Enviar pedido</Button>
        </form>
      </Card>

      <Tabs defaultValue="active">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="active">Ativas {active.length > 0 && <Badge className="ml-1 h-4 text-[10px]">{active.length}</Badge>}</TabsTrigger>
          <TabsTrigger value="incoming">Recebidas {incoming.length > 0 && <Badge className="ml-1 h-4 text-[10px]">{incoming.length}</Badge>}</TabsTrigger>
          <TabsTrigger value="outgoing">Enviadas</TabsTrigger>
          <TabsTrigger value="history">Histórico</TabsTrigger>
        </TabsList>

        <TabsContent value="active">
          <Card className="divide-y divide-border">
            {active.length === 0 ? <div className="p-8 text-center text-muted-foreground">Nenhuma troca ativa</div>
              : active.map((t) => row(t, (
                <div className="flex gap-1">
                  <Button size="sm" onClick={() => setOpen(t.id)}>Abrir</Button>
                  <Button size="sm" variant="ghost" onClick={() => cancel(t.id)}><X className="h-4 w-4" /></Button>
                </div>
              )))}
          </Card>
        </TabsContent>
        <TabsContent value="incoming">
          <Card className="divide-y divide-border">
            {incoming.length === 0 ? <div className="p-8 text-center text-muted-foreground">Sem pedidos</div>
              : incoming.map((t) => row(t, (
                <div className="flex gap-1">
                  <Button size="sm" onClick={() => respond(t.id, true)}><Check className="h-4 w-4" /></Button>
                  <Button size="sm" variant="outline" onClick={() => respond(t.id, false)}><X className="h-4 w-4" /></Button>
                </div>
              )))}
          </Card>
        </TabsContent>
        <TabsContent value="outgoing">
          <Card className="divide-y divide-border">
            {outgoing.length === 0 ? <div className="p-8 text-center text-muted-foreground">Nenhum pedido enviado</div>
              : outgoing.map((t) => row(t, (
                <Button size="sm" variant="ghost" onClick={() => cancel(t.id)}><X className="h-4 w-4" /></Button>
              )))}
          </Card>
        </TabsContent>
        <TabsContent value="history">
          <Card className="divide-y divide-border">
            {history.length === 0 ? <div className="p-8 text-center text-muted-foreground">Sem histórico</div>
              : history.map((t) => row(t, null))}
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!open} onOpenChange={(o) => { if (!o) { setOpen(null); void reload(); } }}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Painel de troca</DialogTitle></DialogHeader>
          {open && <TradePanel id={open} onClose={() => { setOpen(null); void reload(); void refresh(); }} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TradePanel({ id, onClose }: { id: string; onClose: () => void }) {
  const { user, refresh } = useAuth();
  const [data, setData] = useState<{ trade: TradeRow; offers: Offer[]; profiles: Profile[]; lock_seconds: number } | null>(null);
  const [inv, setInv] = useState<InvRow[]>([]);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [form, setForm] = useState<{ kind: "money" | "item"; amount: string; inv: string; qty: string }>({ kind: "money", amount: "", inv: "", qty: "1" });
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const reload = useCallback(async () => {
    try {
      const r = await getTrade({ data: { id } });
      setData(r as typeof data extends null ? never : NonNullable<typeof data>);
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); onClose(); }
  }, [id, onClose]);

  useEffect(() => {
    void reload();
    listInventory({ data: {} }).then((i) => setInv(i as InvRow[]));
  }, [reload]);

  // Polling enquanto aberto
  useEffect(() => {
    intervalRef.current = setInterval(async () => {
      if (!data) return;
      if (data.trade.status === "locked") {
        try {
          const r = await tickTrade({ data: { trade_id: id } }) as { status: string; remaining?: number };
          if (r.status === "completed") {
            toast.success("Troca concluída!");
            await refresh();
            onClose();
            return;
          }
          if (r.status === "locked") setRemaining(Math.ceil(r.remaining ?? 0));
        } catch { /* swallow */ }
      } else {
        setRemaining(null);
      }
      await reload();
    }, 1000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [data, id, onClose, refresh, reload]);

  if (!data) return <div className="p-8 text-center text-muted-foreground">Carregando…</div>;

  const me = data.profiles.find((p) => p.id === user?.id);
  const other = data.profiles.find((p) => p.id !== user?.id);
  const myOffers = data.offers.filter((o) => o.user_id === user?.id);
  const otherOffers = data.offers.filter((o) => o.user_id !== user?.id);
  const isInitiator = data.trade.initiator_id === user?.id;
  const myAccepted = isInitiator ? data.trade.initiator_accepted : data.trade.partner_accepted;
  const otherAccepted = isInitiator ? data.trade.partner_accepted : data.trade.initiator_accepted;
  const locked = data.trade.status === "locked";

  async function add() {
    try {
      if (form.kind === "money") {
        await addTradeOffer({ data: { trade_id: id, kind: "money", amount: Number(form.amount) } });
      } else {
        await addTradeOffer({ data: { trade_id: id, kind: "item", inventory_id: form.inv, quantity: Number(form.qty) } });
      }
      setForm({ kind: form.kind, amount: "", inv: "", qty: "1" });
      await reload();
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }
  async function remove(offId: string) {
    try { await removeTradeOffer({ data: { id: offId } }); await reload(); }
    catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }
  async function toggleAccept() {
    try { await setTradeAccept({ data: { trade_id: id, accept: !myAccepted } }); await reload(); }
    catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }

  function panelOf(profile: Profile | undefined, offers: Offer[], accepted: boolean, isMe: boolean) {
    return (
      <Card className={`p-4 space-y-2 ${accepted ? "ring-2 ring-success/40" : ""}`}>
        <div className="flex items-center gap-2">
          {profile?.avatar_url ? <img src={profile.avatar_url} className="h-8 w-8 rounded-full object-cover" alt="" /> : <div className="h-8 w-8 rounded-full bg-muted" />}
          <div className="flex-1 min-w-0">
            <div className="font-medium truncate">@{profile?.username} {isMe && <Badge variant="outline" className="text-[10px]">você</Badge>}</div>
            <div className="text-[10px] text-muted-foreground">💰 {Number(profile?.credits ?? 0).toFixed(2)}</div>
          </div>
          {accepted && <Badge className="bg-success/20 text-success border-success/30">✓ Aceito</Badge>}
        </div>
        <div className="space-y-1 min-h-[80px]">
          {offers.length === 0 && <div className="text-xs text-muted-foreground italic">Nenhuma oferta</div>}
          {offers.map((o) => (
            <div key={o.id} className="flex items-center gap-2 p-2 rounded bg-muted/40 text-sm">
              {o.kind === "money" ? (
                <span className="font-medium">💰 {Number(o.amount).toFixed(2)}</span>
              ) : (
                <>
                  {o.products?.image_url ? <img src={o.products.image_url} className="h-6 w-6 rounded object-cover" alt="" /> : <div className="h-6 w-6 rounded bg-background" />}
                  <span className="truncate">{o.products?.name} <span className="text-muted-foreground">x{o.quantity}</span></span>
                </>
              )}
              {isMe && !locked && (
                <Button size="sm" variant="ghost" className="ml-auto h-6 w-6 p-0" onClick={() => remove(o.id)}>
                  <Trash2 className="h-3 w-3" />
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {locked && (
        <Card className="p-3 bg-primary/5 border-primary/30 text-center">
          <div className="font-bold text-primary">Confirmando troca em {remaining ?? data.lock_seconds}s…</div>
          <div className="text-xs text-muted-foreground">Qualquer alteração ou desaceitar cancela a contagem.</div>
        </Card>
      )}

      <div className="grid sm:grid-cols-2 gap-3">
        {panelOf(me, myOffers, myAccepted, true)}
        {panelOf(other, otherOffers, otherAccepted, false)}
      </div>

      {!locked && (
        <Card className="p-4 space-y-3">
          <div className="font-medium text-sm">Adicionar à sua oferta</div>
          <div className="grid sm:grid-cols-4 gap-2 items-end">
            <div>
              <Label>Tipo</Label>
              <Select value={form.kind} onValueChange={(v) => setForm({ ...form, kind: v as "money" | "item" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="money">💰 Dinheiro</SelectItem>
                  <SelectItem value="item">📦 Item</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.kind === "money" ? (
              <div className="sm:col-span-2"><Label>Valor</Label><Input type="number" step="0.01" min="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
            ) : (
              <>
                <div className="sm:col-span-2">
                  <Label>Item</Label>
                  <Select value={form.inv} onValueChange={(v) => setForm({ ...form, inv: v })}>
                    <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                    <SelectContent>
                      {inv.map((i) => <SelectItem key={i.id} value={i.id}>{i.products?.name} (x{i.quantity}){i.expires_at ? " ⏳" : ""}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div><Label>Qtd</Label><Input type="number" min="1" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} /></div>
              </>
            )}
            <Button onClick={add}><Plus className="h-4 w-4" /></Button>
          </div>
        </Card>
      )}

      <div className="flex gap-2 justify-end">
        <Button variant="outline" onClick={onClose}>Fechar</Button>
        <Button variant={myAccepted ? "outline" : "default"} onClick={toggleAccept}>
          {myAccepted ? "Desaceitar" : "Aceitar troca"}
        </Button>
      </div>
    </div>
  );
}
