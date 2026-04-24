import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { listTransactions, sendMoney, sendItem, listInventory } from "@/lib/api.functions";
import { useAuth } from "@/lib/auth-context";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Countdown } from "@/components/Countdown";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";

export const Route = createFileRoute("/transactions")({
  component: TxPage,
});

type Tx = {
  id: string; kind: string; status: string; amount: number | null; quantity: number | null;
  expires_at: string | null; note: string | null; created_at: string;
  from_user: string | null; to_user: string | null;
  from_user_profile?: { username: string } | null;
  to_user_profile?: { username: string } | null;
  products?: { name: string } | null;
};
type InvRow = { id: string; quantity: number; expires_at: string | null; products: { name: string } | null };

function TxPage() {
  const { user, refresh } = useAuth();
  const [list, setList] = useState<Tx[]>([]);
  const [inv, setInv] = useState<InvRow[]>([]);
  const [moneyForm, setMoneyForm] = useState({ to: "", amount: "", note: "" });
  const [itemForm, setItemForm] = useState({ inv: "", to: "", qty: "1", note: "" });

  async function reload() {
    const [t, i] = await Promise.all([listTransactions(), listInventory({ data: {} })]);
    setList(t as Tx[]);
    setInv(i as InvRow[]);
  }
  useEffect(() => { void reload(); }, []);

  async function doMoney(e: React.FormEvent) {
    e.preventDefault();
    try {
      await sendMoney({ data: { to_username: moneyForm.to, amount: Number(moneyForm.amount), note: moneyForm.note || undefined } });
      toast.success("Enviado");
      setMoneyForm({ to: "", amount: "", note: "" });
      await refresh(); await reload();
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }
  async function doItem(e: React.FormEvent) {
    e.preventDefault();
    try {
      await sendItem({ data: { inventory_id: itemForm.inv, to_username: itemForm.to, quantity: Number(itemForm.qty), note: itemForm.note || undefined } });
      toast.success("Item enviado");
      setItemForm({ inv: "", to: "", qty: "1", note: "" });
      await reload();
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gradient">Transações</h1>
        <p className="text-muted-foreground text-sm">Envie dinheiro ou itens. Itens com validade vão com o tempo restante.</p>
      </div>

      <Tabs defaultValue="money">
        <TabsList>
          <TabsTrigger value="money">Enviar dinheiro</TabsTrigger>
          <TabsTrigger value="item">Enviar item</TabsTrigger>
          <TabsTrigger value="history">Histórico</TabsTrigger>
        </TabsList>

        <TabsContent value="money">
          <Card className="p-5">
            <form onSubmit={doMoney} className="grid sm:grid-cols-2 gap-3">
              <div><Label>Para (usuário)</Label><Input value={moneyForm.to} onChange={(e) => setMoneyForm({ ...moneyForm, to: e.target.value })} required /></div>
              <div><Label>Valor</Label><Input type="number" step="0.01" min="0.01" value={moneyForm.amount} onChange={(e) => setMoneyForm({ ...moneyForm, amount: e.target.value })} required /></div>
              <div className="sm:col-span-2"><Label>Nota</Label><Input value={moneyForm.note} onChange={(e) => setMoneyForm({ ...moneyForm, note: e.target.value })} /></div>
              <Button type="submit" className="sm:col-span-2">Enviar</Button>
            </form>
          </Card>
        </TabsContent>

        <TabsContent value="item">
          <Card className="p-5">
            <form onSubmit={doItem} className="grid sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <Label>Item (do seu inventário)</Label>
                <Select value={itemForm.inv} onValueChange={(v) => setItemForm({ ...itemForm, inv: v })}>
                  <SelectTrigger><SelectValue placeholder="Escolha um stack" /></SelectTrigger>
                  <SelectContent>
                    {inv.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.products?.name ?? "Item"} (x{r.quantity}){r.expires_at ? " ⏳" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Para</Label><Input value={itemForm.to} onChange={(e) => setItemForm({ ...itemForm, to: e.target.value })} required /></div>
              <div><Label>Qtd</Label><Input type="number" min="1" value={itemForm.qty} onChange={(e) => setItemForm({ ...itemForm, qty: e.target.value })} required /></div>
              <div className="sm:col-span-2"><Label>Nota</Label><Input value={itemForm.note} onChange={(e) => setItemForm({ ...itemForm, note: e.target.value })} /></div>
              <Button type="submit" className="sm:col-span-2">Enviar item</Button>
            </form>
          </Card>
        </TabsContent>

        <TabsContent value="history">
          <Card className="divide-y divide-border">
            {list.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">Sem transações ainda</div>
            ) : list.map((t) => {
              const outgoing = t.from_user === user?.id;
              return (
                <div key={t.id} className="p-3 flex items-center gap-3">
                  <div className={`h-9 w-9 rounded-full grid place-items-center ${outgoing ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}>
                    {outgoing ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownLeft className="h-4 w-4" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium capitalize">{t.kind}</span>
                      <Badge variant="outline" className="text-[10px]">{t.status}</Badge>
                      {t.products?.name && <span className="text-sm text-muted-foreground">— {t.products.name}</span>}
                      {t.expires_at && <Countdown to={t.expires_at} />}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {outgoing ? "Para" : "De"}: @{outgoing ? (t.to_user_profile?.username ?? "—") : (t.from_user_profile?.username ?? "sistema")}
                      {t.note && ` • ${t.note}`}
                    </div>
                  </div>
                  <div className="text-right">
                    {t.amount != null && <div className={`font-bold ${outgoing ? "text-destructive" : "text-success"}`}>{outgoing ? "-" : "+"}💰 {Number(t.amount).toFixed(2)}</div>}
                    {t.quantity && !t.amount && <div className="text-sm">x{t.quantity}</div>}
                    <div className="text-[10px] text-muted-foreground">{new Date(t.created_at).toLocaleString()}</div>
                  </div>
                </div>
              );
            })}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
