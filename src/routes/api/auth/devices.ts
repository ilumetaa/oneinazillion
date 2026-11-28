import { createFileRoute } from "@tanstack/react-router";
import { json, listSessions, requirePlayer, revokeOtherSessions } from "@/lib/arcade-auth.server";

export const Route = createFileRoute("/api/auth/devices")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const s = await requirePlayer(request);
        if (!s) return json({ error: "Sign in first." }, 401);
        return json({ devices: await listSessions(s.player.id, s.token) });
      },
      DELETE: async ({ request }) => {
        const s = await requirePlayer(request);
        if (!s) return json({ error: "Sign in first." }, 401);
        return json({ ok: true, revoked: await revokeOtherSessions(s.player.id, s.token) });
      },
    },
  },
});
