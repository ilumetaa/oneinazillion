import { createFileRoute } from "@tanstack/react-router";
import {
  accountJson, ensureLeaderboardKey, json, listSessions, pruneExpiredSessions, requirePlayer, saveRowsFor, savesByMode, touchSession,
} from "@/lib/arcade-auth.server";

export const Route = createFileRoute("/api/auth/me")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const s = await requirePlayer(request);
        if (!s) return json({ signedIn: false });
        void pruneExpiredSessions();
        void touchSession(s.token);
        const [key, saves, devices] = await Promise.all([
          ensureLeaderboardKey(s.player.id),
          saveRowsFor(s.player.id),
          listSessions(s.player.id, s.token),
        ]);
        return json({ signedIn: true, account: accountJson(s.player), key, saves: savesByMode(saves), devices });
      },
    },
  },
});
