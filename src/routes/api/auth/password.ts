import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { PASSWORD_MAX, PASSWORD_MIN, allowAttempt, hashPassword, json, readBody, requirePlayer, verifyPassword } from "@/lib/arcade-auth.server";

export const Route = createFileRoute("/api/auth/password")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const s = await requirePlayer(request);
        if (!s) return json({ error: "Sign in first." }, 401);
        if (!allowAttempt(`pw:${s.player.id}`, 5)) return json({ error: "Too many attempts. Wait a minute and try again." }, 429);
        const body = await readBody<{ current?: string; next?: string }>(request);
        if (!body) return json({ error: "Bad request." }, 400);
        const current = typeof body.current === "string" ? body.current : "";
        const next = typeof body.next === "string" ? body.next : "";
        if (next.length < PASSWORD_MIN || next.length > PASSWORD_MAX)
          return json({ error: `New password needs ${PASSWORD_MIN}–${PASSWORD_MAX} characters.` }, 400);
        const { data: p } = await supabaseAdmin.from("players").select("password_hash").eq("id", s.player.id).maybeSingle();
        if (!p || !verifyPassword(current, p.password_hash)) return json({ error: "Current password is not correct." }, 401);
        await supabaseAdmin.from("players").update({ password_hash: hashPassword(next) }).eq("id", s.player.id);
        return json({ ok: true });
      },
    },
  },
});
