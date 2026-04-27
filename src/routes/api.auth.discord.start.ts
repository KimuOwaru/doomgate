import { createFileRoute } from "@tanstack/react-router";
import { setCookie, getRequestUrl } from "@tanstack/react-start/server";

export const Route = createFileRoute("/api/auth/discord/start")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const clientId = process.env.DISCORD_CLIENT_ID;
        if (!clientId) {
          return new Response("DISCORD_CLIENT_ID não configurado", { status: 500 });
        }
        const url = new URL(request.url);
        const mode = url.searchParams.get("mode") === "reverify" ? "reverify" : "signup";

        const origin = `${url.protocol}//${url.host}`;
        const redirectUri = `${origin}/api/auth/discord/callback`;
        const state = crypto.randomUUID();

        // Store mode + state in short-lived cookie for CSRF check + flow
        setCookie("discord_oauth_state", `${state}.${mode}`, {
          httpOnly: true,
          sameSite: "lax",
          secure: true,
          path: "/",
          maxAge: 60 * 10,
        });

        const authUrl = new URL("https://discord.com/api/oauth2/authorize");
        authUrl.searchParams.set("client_id", clientId);
        authUrl.searchParams.set("redirect_uri", redirectUri);
        authUrl.searchParams.set("response_type", "code");
        authUrl.searchParams.set("scope", "identify");
        authUrl.searchParams.set("state", state);
        authUrl.searchParams.set("prompt", "consent");

        return new Response(null, { status: 302, headers: { Location: authUrl.toString() } });
      },
    },
  },
});

// silence unused import in some toolchains
void getRequestUrl;
