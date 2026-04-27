import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { updateAvatar } from "@/lib/auth.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ImageUploader } from "@/components/ImageUploader";
import { Sun, Moon, LogOut, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useEffect } from "react";

export const Route = createFileRoute("/settings")({
  component: Settings,
});

function Settings() {
  const { user, setTheme, refresh, logout } = useAuth();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("discord_ok")) {
      toast.success("Bloxlink re-verificado!");
      void refresh();
    }
    const err = params.get("discord_error");
    if (err) toast.error(err);
    if (params.get("discord_ok") || err) {
      const u = new URL(window.location.href);
      u.searchParams.delete("discord_ok");
      u.searchParams.delete("discord_error");
      window.history.replaceState({}, "", u.toString());
    }
  }, [refresh]);

  async function saveAvatar(url: string | null) {
    try {
      await updateAvatar({ data: { avatar_url: url } });
      toast.success("Foto atualizada");
      await refresh();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro");
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-3xl font-bold text-gradient">Configurações</h1>
      </div>

      <Card className="p-5 space-y-4">
        <h2 className="font-semibold">Foto do perfil</h2>
        <p className="text-xs text-muted-foreground">Aparece nos chats e em todo o app.</p>
        <ImageUploader value={user?.avatar_url ?? null} onChange={saveAvatar} label="Avatar" />
      </Card>

      <Card className="p-5 space-y-4">
        <h2 className="font-semibold">Tema</h2>
        <div className="flex gap-2">
          <Button variant={user?.theme === "dark" ? "default" : "outline"} onClick={() => setTheme("dark")}>
            <Moon className="h-4 w-4 mr-2" /> Escuro
          </Button>
          <Button variant={user?.theme === "light" ? "default" : "outline"} onClick={() => setTheme("light")}>
            <Sun className="h-4 w-4 mr-2" /> Claro
          </Button>
        </div>
      </Card>

      <Card className="p-5 space-y-2">
        <h2 className="font-semibold">Conta</h2>
        <div className="text-sm">Usuário: <span className="font-medium">@{user?.username}</span></div>
        <div className="text-sm">
          Tipo:{" "}
          <span className="font-medium">
            {user?.account_type === "corporate" ? "Corporativa" : "Pessoal"}
          </span>
        </div>
        {user?.account_type === "personal" && user?.roblox_username && (
          <div className="text-sm">Roblox: <span className="font-medium">{user.roblox_username}</span></div>
        )}
        {user?.account_type === "corporate" && user?.roblox_bank && (
          <div className="text-sm">Bank: <span className="font-medium">{user.roblox_bank}</span></div>
        )}
        <div className="text-sm">Saldo: <span className="text-gradient font-bold">💰 {Number(user?.credits ?? 0).toFixed(2)}</span></div>
        {user?.isAdmin && <div className="text-sm text-warning">★ Administrador</div>}
        <p className="text-xs text-muted-foreground pt-2">
          O tipo de conta e o vínculo Roblox/Bank só podem ser alterados por um administrador.
        </p>
      </Card>

      <Card className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-primary" />
          <h2 className="font-semibold">Verificação Bloxlink</h2>
        </div>
        <p className="text-xs text-muted-foreground">
          Se você trocou o Roblox vinculado no Bloxlink, clique abaixo para atualizar aqui.
        </p>
        <div className="text-sm">
          Discord: <span className="font-medium">{user?.discord_username ? `@${user.discord_username}` : "—"}</span>
        </div>
        <Button asChild variant="outline" className="w-full sm:w-auto">
          <a href="/api/auth/discord/start?mode=reverify">Re-verificar Bloxlink</a>
        </Button>
      </Card>

      <Card className="p-5 space-y-3">
        <h2 className="font-semibold">Sessão</h2>
        <Button variant="destructive" onClick={() => logout()} className="w-full sm:w-auto">
          <LogOut className="h-4 w-4 mr-2" /> Sair da conta
        </Button>
      </Card>
    </div>
  );
}
