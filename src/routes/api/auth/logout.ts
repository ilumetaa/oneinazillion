import { createFileRoute } from "@tanstack/react-router";
import { clearCookie, currentToken, destroySession, json } from "@/lib/arcade-auth.server";

export const Route = createFileRoute("/api/auth/logout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = currentToken(request);
        if (token) await destroySession(token).catch(() => undefined);
        return json({ ok: true }, 200, clearCookie());
      },
    },
  },
});
