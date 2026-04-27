import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getSiteSettings } from "@/lib/api.functions";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/register")({
  component: RegisterPage,
});

function RegisterPage() {
  const [branding, setBranding] = useState<{ site_name: string; logo_url: string | null }>({ site_name: "Anything", logo_url: null });

  useEffect(() => {
    getSiteSettings().then((b) => setBranding({ site_name: b.site_name, logo_url: b.logo_url ?? null }));
  }, []);

  return (
    <div className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-sm bg-card border border-border rounded-2xl p-6 shadow-card space-y-5">
        <div className="text-center space-y-1">
          {branding.logo_url ? (
            <img src={branding.logo_url} alt={branding.site_name} className="mx-auto h-12 w-12 rounded-2xl object-cover shadow-glow" />
          ) : (
            <div className="mx-auto h-12 w-12 rounded-2xl gradient-primary shadow-glow" />
          )}
          <h1 className="text-2xl font-bold text-gradient">{branding.site_name}</h1>
          <p className="text-sm text-muted-foreground">Crie sua conta com Discord + Bloxlink</p>
        </div>

        <div className="rounded-lg bg-muted/40 border border-border p-3 text-xs text-muted-foreground space-y-2">
          <p>Para criar sua conta você precisa ter sua conta do Discord vinculada ao seu Roblox no <a className="text-primary hover:underline" href="https://blox.link" target="_blank" rel="noreferrer">Bloxlink</a>.</p>
          <p>Vamos buscar seu usuário do Roblox automaticamente. Se ele ainda não existir no banco, será criado com saldo zero.</p>
        </div>

        <Button asChild className="w-full bg-[#5865F2] hover:bg-[#4752c4] text-white">
          <a href="/api/auth/discord/start?mode=signup">Continuar com Discord</a>
        </Button>

        <div className="text-sm text-center text-muted-foreground">
          Já tem conta? <Link to="/login" className="text-primary hover:underline">Entrar</Link>
        </div>
      </div>
    </div>
  );
}
