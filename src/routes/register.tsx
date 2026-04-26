import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { register } from "@/lib/auth.functions";
import { useAuth } from "@/lib/auth-context";
import { getSiteSettings } from "@/lib/api.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const Route = createFileRoute("/register")({
  component: RegisterPage,
});

function RegisterPage() {
  const router = useRouter();
  const { refresh } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [branding, setBranding] = useState<{ site_name: string; logo_url: string | null }>({ site_name: "Anything", logo_url: null });

  useEffect(() => {
    getSiteSettings().then((b) => setBranding({ site_name: b.site_name, logo_url: b.logo_url ?? null }));
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await register({ data: { username, password } });
      await refresh();
      router.navigate({ to: "/" });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao criar conta");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center p-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm bg-card border border-border rounded-2xl p-6 shadow-card space-y-4">
        <div className="text-center space-y-1">
          {branding.logo_url ? (
            <img src={branding.logo_url} alt={branding.site_name} className="mx-auto h-12 w-12 rounded-2xl object-cover shadow-glow" />
          ) : (
            <div className="mx-auto h-12 w-12 rounded-2xl gradient-primary shadow-glow" />
          )}
          <h1 className="text-2xl font-bold text-gradient">{branding.site_name}</h1>
          <p className="text-sm text-muted-foreground">Crie sua conta</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="u">Usuário</Label>
          <Input id="u" value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} maxLength={32} pattern="[a-zA-Z0-9_]+" />
          <p className="text-xs text-muted-foreground">Apenas letras, números e _</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="p">Senha</Label>
          <Input id="p" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={4} maxLength={200} />
        </div>
        <Button type="submit" className="w-full" disabled={busy}>{busy ? "Criando..." : "Cadastrar"}</Button>
        <div className="text-sm text-center text-muted-foreground">
          Já tem conta? <Link to="/login" className="text-primary hover:underline">Entrar</Link>
        </div>
      </form>
    </div>
  );
}
