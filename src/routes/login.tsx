import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { login } from "@/lib/auth.functions";
import { useAuth } from "@/lib/auth-context";
import { getSiteSettings } from "@/lib/api.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

function LoginPage() {
  const router = useRouter();
  const { refresh } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [branding, setBranding] = useState<{ site_name: string; logo_url: string | null }>({ site_name: "Anything", logo_url: null });

  useEffect(() => {
    getSiteSettings().then((b) => setBranding({ site_name: b.site_name, logo_url: b.logo_url ?? null }));
    // Mostrar erro vindo do callback do Discord, se houver
    const params = new URLSearchParams(window.location.search);
    const err = params.get("discord_error");
    if (err) {
      toast.error(err);
      const u = new URL(window.location.href);
      u.searchParams.delete("discord_error");
      window.history.replaceState({}, "", u.toString());
    }
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await login({ data: { username, password } });
      await refresh();
      router.navigate({ to: "/" });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao entrar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-sm bg-card border border-border rounded-2xl p-6 shadow-card space-y-4">
        <div className="text-center space-y-1">
          {branding.logo_url ? (
            <img src={branding.logo_url} alt={branding.site_name} className="mx-auto h-12 w-12 rounded-2xl object-cover shadow-glow" />
          ) : (
            <div className="mx-auto h-12 w-12 rounded-2xl gradient-primary shadow-glow" />
          )}
          <h1 className="text-2xl font-bold text-gradient">{branding.site_name}</h1>
          <p className="text-sm text-muted-foreground">Entre na sua conta</p>
        </div>

        <Button asChild className="w-full bg-[#5865F2] hover:bg-[#4752c4] text-white">
          <a href="/api/auth/discord/start?mode=signup">Entrar rápido com Discord</a>
        </Button>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <div className="h-px bg-border flex-1" /> ou usuário e senha <div className="h-px bg-border flex-1" />
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="u">Usuário</Label>
            <Input id="u" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus required maxLength={64} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="p">Senha</Label>
            <Input id="p" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required maxLength={200} />
          </div>
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "Entrando..." : "Entrar"}</Button>
        </form>

        <div className="text-sm text-center text-muted-foreground">
          Não tem conta? <Link to="/register" className="text-primary hover:underline">Cadastre-se com Discord</Link>
        </div>
      </div>
    </div>
  );
}
