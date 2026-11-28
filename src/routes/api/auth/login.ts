import { createFileRoute } from "@tanstack/react-router";
import {
  allowAttempt, clearLoginFailures, clientIp, createSession, ensureLeaderboardKey, findPlayerByName,
  json, loginBlockSeconds, noteLoginFailure, readBody, saveRowsFor, savesByMode, sessionCookie, verifyPassword,
} from "@/lib/arcade-auth.server";

export const Route = createFileRoute("/api/auth/login")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ip = clientIp(request);
        const userAgent = request.headers.get("user-agent") ?? "";
        const body = await readBody<{ username?: string; password?: string; remember?: boolean }>(request);
        if (!body) return json({ error: "Bad request." }, 400);
        const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
        const password = typeof body.password === "string" ? body.password : "";
        const remember = body.remember !== false;
        if (!username || !password) return json({ error: "Enter your player name and password." }, 400);

        const guardKey = `${ip}|${username}`;
        const blocked = loginBlockSeconds(guardKey);
        if (blocked > 0) return json({ error: `Too many wrong passwords. Try again in ${blocked} seconds.`, retryAfter: blocked }, 429);
        if (!allowAttempt(`login:${ip}`, 40)) return json({ error: "Too many attempts from this device. Wait a minute." }, 429);

        const p = await findPlayerByName(username);
        if (!p) return json({ needsAccount: true, error: "No account with that name yet." }, 404);
        if (!verifyPassword(password, p.password_hash)) {
          const wait = noteLoginFailure(guardKey);
          return json({ error: "Wrong password. Your name is right, the password is not.", retryAfter: wait }, 401);
        }
        clearLoginFailures(guardKey);
        const token = await createSession(p.id, { remember, userAgent });
        const [key, saves] = await Promise.all([ensureLeaderboardKey(p.id), saveRowsFor(p.id)]);
        return json(
          {
            account: { id: p.id, name: p.username, role: p.role === "admin" ? "admin" : "player", createdAt: new Date(p.created_at).getTime() },
            key,
            saves: savesByMode(saves),
          },
          200,
          sessionCookie(token, remember),
        );
      },
    },
  },
});
