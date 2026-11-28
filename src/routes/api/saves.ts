import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Json } from "@/integrations/supabase/types";
import { json, readBody, requirePlayer, saveRowsFor, savesByMode } from "@/lib/arcade-auth.server";

const MODES = new Set(["normal", "hardcore"]);
const MAX_SAVE_BYTES = 200_000;

export const Route = createFileRoute("/api/saves")({
  server: {
    handlers: {
      PUT: async ({ request }) => {
        const s = await requirePlayer(request);
        if (!s) return json({ error: "Sign in first." }, 401);
        const body = await readBody<{ mode?: string; save?: unknown }>(request);
        if (!body) return json({ error: "Bad request." }, 400);
        const mode = typeof body.mode === "string" ? body.mode : "";
        if (!MODES.has(mode)) return json({ error: "Unknown mode." }, 400);
        if (!body.save || typeof body.save !== "object" || Array.isArray(body.save)) return json({ error: "Bad save payload." }, 400);
        if (JSON.stringify(body.save).length > MAX_SAVE_BYTES) return json({ error: "Save payload is too large." }, 413);
        const { error } = await supabaseAdmin
          .from("game_saves")
          .upsert({ player_id: s.player.id, mode, save: body.save as Json, updated_at: new Date().toISOString() }, { onConflict: "player_id,mode" });
        if (error) return json({ error: "Could not save." }, 500);
        return json({ ok: true });
      },
      GET: async ({ request }) => {
        const s = await requirePlayer(request);
        if (!s) return json({ error: "Sign in first." }, 401);
        return json({ saves: savesByMode(await saveRowsFor(s.player.id)) });
      },
    },
  },
});
