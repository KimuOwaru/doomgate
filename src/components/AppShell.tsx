import { Link, Outlet, useLocation, useRouter } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { useEffect, useState } from "react";
import { getSiteSettings } from "@/lib/api.functions";
import { Button } from "@/components/ui/button";
import { Sun, Moon, LogOut, Store, Package, MessageCircle, Users, Settings, Receipt, Shield, ArrowLeftRight, Landmark } from "lucide-react";

export function AppShell() {
  const { user, loading, logout, setTheme } = useAuth();
  const router = useRouter();
  const location = useLocation();
  const [branding, setBranding] = useState<{ site_name: string; logo_url: string | null }>({ site_name: "Anything", logo_url: null });
  const isPublicRoute = location.pathname.startsWith("/login") || location.pathname.startsWith("/register");

  useEffect(() => {
    getSiteSettings().then((b) => setBranding({ site_name: b.site_name, logo_url: b.logo_url ?? null }));
  }, []);

  useEffect(() => {
    if (!loading && !user && !isPublicRoute) {
      router.navigate({ to: "/login" });
    }
  }, [isPublicRoute, loading, user, router]);

  if (loading) {
    return <div className="grid min-h-screen place-items-center text-muted-foreground">Carregando...</div>;
  }

  if (!user) {
    if (isPublicRoute) return <Outlet />;
    return <div className="grid min-h-screen place-items-center text-muted-foreground">Redirecionando...</div>;
  }

  const nav: Array<{ to: string; label: string; Icon: typeof Store; show: boolean }> = [
    { to: "/", label: "Loja", Icon: Store, show: true },
    { to: "/inventory", label: "Inventário", Icon: Package, show: true },
    { to: "/chat", label: "Chat", Icon: MessageCircle, show: true },
    { to: "/trades", label: "Trocas", Icon: ArrowLeftRight, show: true },
    { to: "/transactions", label: "Transações", Icon: Receipt, show: true },
    { to: "/taxes", label: "Impostos", Icon: Landmark, show: true },
    { to: "/admin", label: "Painel Admin", Icon: Shield, show: user.isAdmin },
    { to: "/users", label: "Usuários", Icon: Users, show: user.isAdmin },
    { to: "/settings", label: "Configurações", Icon: Settings, show: true },
  ];

  return (
    <div className="grid min-h-screen md:grid-cols-[260px_1fr]">
      <aside className="hidden md:flex flex-col bg-sidebar border-r border-sidebar-border p-4 gap-2">
        <Link to="/" className="flex items-center gap-3 px-2 py-3 mb-2">
          {branding.logo_url ? (
            <img src={branding.logo_url} alt={branding.site_name} className="h-9 w-9 rounded-lg object-cover" />
          ) : (
            <div className="h-9 w-9 rounded-lg gradient-primary shadow-glow" />
          )}
          <span className="font-bold text-lg text-gradient">{branding.site_name}</span>
        </Link>
        <div className="flex-1 flex flex-col gap-1">
          {nav.filter((n) => n.show).map(({ to, label, Icon }) => (
            <Link
              key={to}
              to={to}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition"
              activeProps={{ className: "flex items-center gap-3 rounded-lg px-3 py-2 bg-sidebar-accent text-sidebar-accent-foreground font-medium" }}
              activeOptions={{ exact: to === "/" }}
            >
              <Icon className="h-4 w-4" /> {label}
              {to === "/chat" && (user.pendingFriends + user.pendingGroups > 0) && (
                <span className="ml-auto text-xs bg-primary text-primary-foreground rounded-full px-2">
                  {user.pendingFriends + user.pendingGroups}
                </span>
              )}
            </Link>
          ))}
        </div>
        <div className="border-t border-sidebar-border pt-3 mt-2">
          <div className="px-2 py-2 text-sm">
            <div className="font-medium">{user.display_name || user.username}</div>
            <div className="text-muted-foreground">@{user.username}</div>
            <div className="mt-1 text-xs">💰 <span className="text-gradient font-bold">{Number(user.credits).toFixed(2)}</span></div>
          </div>
          <div className="flex gap-2 px-2">
            <Button size="sm" variant="ghost" onClick={() => setTheme(user.theme === "dark" ? "light" : "dark")} title="Alternar tema">
              {user.theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => logout()} title="Sair">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </aside>

      <div className="md:hidden fixed top-0 inset-x-0 z-30 bg-sidebar border-b border-sidebar-border px-3 py-2 flex items-center gap-2 overflow-x-auto">
        {branding.logo_url ? (
          <img src={branding.logo_url} alt="" className="h-7 w-7 rounded-md object-cover" />
        ) : (
          <div className="h-7 w-7 rounded-md gradient-primary" />
        )}
        <span className="font-bold text-sm">{branding.site_name}</span>
        <div className="flex-1 flex gap-1 overflow-x-auto">
          {nav.filter((n) => n.show).map(({ to, label, Icon }) => (
            <Link
              key={to}
              to={to}
              className="px-2 py-1 rounded text-xs flex items-center gap-1 text-sidebar-foreground hover:bg-sidebar-accent shrink-0"
              activeProps={{ className: "px-2 py-1 rounded text-xs flex items-center gap-1 bg-sidebar-accent text-sidebar-accent-foreground shrink-0" }}
              activeOptions={{ exact: to === "/" }}
            >
              <Icon className="h-3 w-3" />{label}
            </Link>
          ))}
        </div>
      </div>

      <main className="p-4 md:p-8 pt-16 md:pt-8 max-w-7xl w-full mx-auto">
        <Outlet />
      </main>
    </div>
  );
}
