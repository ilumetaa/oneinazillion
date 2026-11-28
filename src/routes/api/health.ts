import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const { error } = await supabaseAdmin.from("biome_events").select("id").limit(1);
        return error ? Response.json({ ok: false }, { status: 500 }) : Response.json({ ok: true });
      },
    },
  },
});
