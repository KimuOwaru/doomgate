import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { updateRoblox } from "@/lib/auth.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Sun, Moon } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/settings")({
  component: Settings,
});

function Settings() {
  const { user, setTheme, refresh } = useAuth();
  const [accountType, setAccountType] = useState<"personal" | "corporate">(user?.account_type ?? "personal");
  const [roblox, setRoblox] = useState(user?.roblox_username ?? "");

  async function save() {
    try {
      await updateRoblox({ data: { account_type: accountType, roblox_username: roblox || null } });
      toast.success("Atualizado");
      await refresh();
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Erro"); }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-3xl font-bold text-gradient">Configurações</h1>
      </div>

      <Card className="p-5 space-y-4">
        <h2 className="font-semibold">Tema</h2>
        <div className="flex gap-2">
          <Button variant={user?.theme === "dark" ? "default" : "outline"} onClick={() => setTheme("dark")}><Moon className="h-4 w-4 mr-2" /> Escuro</Button>
          <Button variant={user?.theme === "light" ? "default" : "outline"} onClick={() => setTheme("light")}><Sun className="h-4 w-4 mr-2" /> Claro</Button>
        </div>
      </Card>

      <Card className="p-5 space-y-4">
        <h2 className="font-semibold">Tipo de conta</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label>Tipo</Label>
            <Select value={accountType} onValueChange={(v) => setAccountType(v as "personal" | "corporate")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="personal">Pessoal (Roblox)</SelectItem>
                <SelectItem value="corporate">Corporativa</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {accountType === "personal" && (
            <div>
              <Label>Nick Roblox</Label>
              <Input value={roblox} onChange={(e) => setRoblox(e.target.value)} placeholder="seu_nick_roblox" />
            </div>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Contas pessoais sincronizam o saldo automaticamente com a API Roblox.</p>
        <Button onClick={save}>Salvar</Button>
      </Card>

      <Card className="p-5 space-y-2">
        <h2 className="font-semibold">Conta</h2>
        <div className="text-sm">Usuário: <span className="font-medium">@{user?.username}</span></div>
        <div className="text-sm">Saldo: <span className="text-gradient font-bold">💰 {Number(user?.credits ?? 0).toFixed(2)}</span></div>
        {user?.isAdmin && <div className="text-sm text-warning">★ Administrador</div>}
      </Card>
    </div>
  );
}
