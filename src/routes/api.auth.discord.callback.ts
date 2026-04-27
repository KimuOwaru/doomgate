import { createFileRoute } from "@tanstack/react-router";
import { getCookie, deleteCookie, setCookie } from "@tanstack/react-start/server";
import crypto from "crypto";
import { sb } from "@/lib/sb";
import { bloxlinkLookup, ensureExternalRobloxUser } from "@/lib/bloxlink";

const COOKIE_NAME = "anything_session";
const SECRET = process.env.SUPABASE_SERVICE_ROLE_KEY || "fallback-dev-secret-change-me";
function sign(value: string) {
  const sig = crypto.createHmac("sha256", SECRET).update(value).digest("hex").slice(0, 32);
  return `${value}.${sig}`;
}

export const Route = createFileRoute("/api/auth/discord/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        const cookie = getCookie("discord_oauth_state") || "";
        deleteCookie("discord_oauth_state", { path: "/" });

        const errorRedirect = (msg: string, target: "/login" | "/settings" = "/login") => {
          const u = new URL(target, url.origin);
          u.searchParams.set("discord_error", msg);
          return new Response(null, { status: 302, headers: { Location: u.toString() } });
        };

        if (!code || !state) return errorRedirect("Discord não retornou um código");
        const [savedState, mode] = cookie.split(".");
        if (!savedState || savedState !== state) return errorRedirect("Estado inválido (CSRF)");
        const isReverify = mode === "reverify";

        const clientId = process.env.DISCORD_CLIENT_ID;
        const clientSecret = process.env.DISCORD_CLIENT_SECRET;
        if (!clientId || !clientSecret) return errorRedirect("OAuth Discord não configurado");

        const redirectUri = `${url.protocol}//${url.host}/api/auth/discord/callback`;

        // 1) Trocar code por access_token
        let discordId = "";
        let discordUsername = "";
        try {
          const tr = await fetch("https://discord.com/api/oauth2/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              client_id: clientId,
              client_secret: clientSecret,
              grant_type: "authorization_code",
              code,
              redirect_uri: redirectUri,
            }),
          });
          if (!tr.ok) {
            const t = await tr.text().catch(() => "");
            return errorRedirect(`Falha ao autenticar Discord: ${t.slice(0, 120)}`, isReverify ? "/settings" : "/login");
          }
          const tok = (await tr.json()) as { access_token: string };
          const ur = await fetch("https://discord.com/api/users/@me", {
            headers: { Authorization: `Bearer ${tok.access_token}` },
          });
          if (!ur.ok) return errorRedirect("Falha ao ler usuário do Discord", isReverify ? "/settings" : "/login");
          const u2 = (await ur.json()) as { id: string; username: string; global_name?: string };
          discordId = u2.id;
          discordUsername = u2.global_name || u2.username;
        } catch (e) {
          return errorRedirect("Erro de rede com Discord", isReverify ? "/settings" : "/login");
        }

        // 2) Bloxlink lookup
        let robloxUsername = "";
        try {
          const r = await bloxlinkLookup(discordId);
          robloxUsername = r.robloxUsername;
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : "Bloxlink falhou";
          return errorRedirect(msg, isReverify ? "/settings" : "/login");
        }

        // 3) Garantir usuário externo (Roblox API) com money 0 se não existir
        await ensureExternalRobloxUser(robloxUsername);

        // 4) Reverify ou criar/encontrar profile
        if (isReverify) {
          // Pegar sessão atual
          const sessSigned = getCookie(COOKIE_NAME);
          const sess = sessSigned ? sessSigned.slice(0, sessSigned.lastIndexOf(".")) : "";
          if (!sess) return errorRedirect("Sessão expirada", "/login");
          // Conferir se esse discord já pertence a outra conta
          const { data: ownerId } = await sb.rpc("find_profile_by_discord", { _discord_id: discordId });
          if (ownerId && ownerId !== sess) {
            return errorRedirect("Esse Discord já está vinculado a outra conta", "/settings");
          }
          await sb.rpc("reverify_bloxlink", {
            _user_id: sess,
            _discord_id: discordId,
            _discord_username: discordUsername,
            _roblox_username: robloxUsername,
          });
          const ok = new URL("/settings", url.origin);
          ok.searchParams.set("discord_ok", "1");
          return new Response(null, { status: 302, headers: { Location: ok.toString() } });
        }

        // signup/login flow: encontrar perfil existente pelo discord_id, senão criar
        const { data: existingId } = await sb.rpc("find_profile_by_discord", { _discord_id: discordId });
        let userId: string | null = (existingId as string | null) ?? null;

        if (!userId) {
          const { data: newId, error } = await sb.rpc("create_profile_from_discord", {
            _discord_id: discordId,
            _discord_username: discordUsername,
            _roblox_username: robloxUsername,
          });
          if (error || !newId) return errorRedirect(error?.message || "Erro ao criar conta");
          userId = newId as string;
        } else {
          // Atualizar dados (caso roblox tenha mudado, mantém sincronizado também no login)
          await sb.rpc("reverify_bloxlink", {
            _user_id: userId,
            _discord_id: discordId,
            _discord_username: discordUsername,
            _roblox_username: robloxUsername,
          });
        }

        // 5) Setar cookie de sessão
        setCookie(COOKIE_NAME, sign(userId!), {
          httpOnly: true,
          sameSite: "none",
          secure: true,
          path: "/",
          maxAge: 60 * 60 * 24 * 30,
        });

        return new Response(null, { status: 302, headers: { Location: "/" } });
      },
    },
  },
});
