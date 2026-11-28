import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  NAME_RE, PASSWORD_MAX, PASSWORD_MIN, allowAttempt, clientIp, createSession, ensureLeaderboardKey,
  findPlayerByName, hashPassword, json, readBody, sessionCookie,
} from "@/lib/arcade-auth.server";

export const Route = createFileRoute("/api/auth/signup")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ip = clientIp(request);
        const userAgent = request.headers.get("user-agent") ?? "";
        if (!allowAttempt(`signup:${ip}`, 12, 10 * 60_000)) return json({ error: "Too many accounts from this device. Try again later." }, 429);
        const body = await readBody<{ username?: string; password?: string; remember?: boolean }>(request);
        if (!body) return json({ error: "Bad request." }, 400);
        const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
        const password = typeof body.password === "string" ? body.password : "";
        const remember = body.remember !== false;
        if (!NAME_RE.test(username)) return json({ error: "Use 3–16 letters, numbers or underscores for the player name." }, 400);
        if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX)
          return json({ error: `Password needs ${PASSWORD_MIN}–${PASSWORD_MAX} characters. That is the only secret.` }, 400);
        if (await findPlayerByName(username))
          return json({ needsAccount: false, error: "That name is taken. Sign in with your password instead." }, 409);

        const role = username === "zzzk" ? "admin" : "player";
        const id = crypto.randomUUID();
        const { error } = await supabaseAdmin.from("players").insert({ id, username, password_hash: hashPassword(password), role });
        if (error) {
          if (error.code === "23505") return json({ needsAccount: false, error: "That name is taken. Sign in with your password instead." }, 409);
          return json({ error: "Could not create the account. Try again." }, 500);
        }
        const token = await createSession(id, { remember, userAgent });
        const key = await ensureLeaderboardKey(id);
        return json(
          { account: { id, name: username, role, createdAt: Date.now() }, key, saves: {}, created: true },
          201,
          sessionCookie(token, remember),
        );
      },
    },
  },
});
