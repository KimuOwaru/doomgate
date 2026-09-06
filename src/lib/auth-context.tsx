import { createContext, useContext, useEffect, useMemo, useState, useCallback } from "react";
import { me, logout as logoutFn, updateTheme } from "@/lib/auth.functions";

export type Me = NonNullable<Awaited<ReturnType<typeof me>>>;

type AuthCtx = {
  user: Me | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  setTheme: (t: "dark" | "light") => Promise<void>;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const m = await me();
      setUser(m as Me | null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Mantém o saldo sincronizado com a API externa enquanto a aba está aberta.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const id = window.setInterval(tick, 15000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [refresh]);


  // Apply theme to <html>
  useEffect(() => {
    const t = user?.theme === "light" ? "light" : "dark";
    document.documentElement.classList.toggle("light", t === "light");
    document.documentElement.classList.toggle("dark", t === "dark");
  }, [user?.theme]);

  const value = useMemo<AuthCtx>(
    () => ({
      user,
      loading,
      refresh,
      logout: async () => {
        await logoutFn();
        setUser(null);
        window.location.href = "/login";
      },
      setTheme: async (t) => {
        if (!user) {
          document.documentElement.classList.toggle("light", t === "light");
          document.documentElement.classList.toggle("dark", t === "dark");
          return;
        }
        await updateTheme({ data: { theme: t } });
        await refresh();
      },
    }),
    [user, loading, refresh]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth precisa de AuthProvider");
  return ctx;
}
