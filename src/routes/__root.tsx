import { Outlet, createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import appCss from "../styles.css?url";
import { AuthProvider } from "@/lib/auth-context";
import { AppShell } from "@/components/AppShell";
import { Toaster } from "sonner";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Painel DoomGate" },
      { name: "description", content: "Loja e inventário" },
      { property: "og:title", content: "Painel DoomGate" },
      { name: "twitter:title", content: "Painel DoomGate" },
      { property: "og:description", content: "Loja e inventário" },
      { name: "twitter:description", content: "Loja e inventário" },
      { property: "og:image", content: "https://storage.googleapis.com/gpt-engineer-file-uploads/T5YH5IF90kcertMkVluyreV894Q2/social-images/social-1777000608018-Banner_para_Perfil_do_Discord_Logotipo_de_Games_Dinâmico_em_Verde_Neon_Amarelo_Neon.webp" },
      { name: "twitter:image", content: "https://storage.googleapis.com/gpt-engineer-file-uploads/T5YH5IF90kcertMkVluyreV894Q2/social-images/social-1777000608018-Banner_para_Perfil_do_Discord_Logotipo_de_Games_Dinâmico_em_Verde_Neon_Amarelo_Neon.webp" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: () => (
    <div className="grid min-h-screen place-items-center text-center p-6">
      <div>
        <h1 className="text-7xl font-bold text-gradient">404</h1>
        <p className="mt-2 text-muted-foreground">Página não encontrada</p>
        <a href="/" className="mt-6 inline-block px-4 py-2 rounded-lg gradient-primary text-primary-foreground font-medium">Início</a>
      </div>
    </div>
  ),
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className="dark">
      <head><HeadContent /></head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  return (
    <AuthProvider>
      <Toaster theme="dark" position="top-right" richColors />
      <AppShell />
    </AuthProvider>
  );
}
