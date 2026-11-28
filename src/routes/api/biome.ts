import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { json, readBody, requirePlayer } from "@/lib/arcade-auth.server";
// Shared with the browser so both sides agree on the schedule.
import { isBiomeId, weatherAt } from "@/arcade/game/biomes";

async function activeOverride(now: Date) {
  const iso = now.toISOString();
  const { data } = await supabaseAdmin
    .from("biome_events").select("*").lte("starts_at", iso).gt("ends_at", iso)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!data) return null;
  return { biome: data.biome, startsAt: new Date(data.starts_at).getTime(), endsAt: new Date(data.ends_at).getTime() };
}

async function report() {
  const now = new Date();
  let override: Awaited<ReturnType<typeof activeOverride>> = null;
  try { override = await activeOverride(now); } catch { /* schedule alone still works */ }
  return weatherAt(now.getTime(), override);
}

async function requireAdmin(request: Request) {
  const s = await requirePlayer(request);
  return s && s.player.role === "admin" ? s.player : null;
}

export const Route = createFileRoute("/api/biome")({
  server: {
    handlers: {
      GET: async () => json(await report()),
      POST: async ({ request }) => {
        const admin = await requireAdmin(request);
        if (!admin) return json({ error: "Administrator access is required." }, 403);
        const body = await readBody<{ biome?: string; minutes?: number }>(request);
        if (!body) return json({ error: "Bad request." }, 400);
        const biome = typeof body.biome === "string" ? body.biome : "";
        if (!isBiomeId(biome)) return json({ error: "Unknown biome." }, 400);
        const minutes = Math.min(60, Math.max(1, Math.round(Number(body.minutes) || 5)));
        const startsAt = new Date();
        const endsAt = new Date(startsAt.getTime() + minutes * 60_000);
        await supabaseAdmin.from("biome_events").insert({ biome, starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), created_by: admin.username });
        return json(await report());
      },
      DELETE: async ({ request }) => {
        const admin = await requireAdmin(request);
        if (!admin) return json({ error: "Administrator access is required." }, 403);
        const iso = new Date().toISOString();
        await supabaseAdmin.from("biome_events").update({ ends_at: iso }).lte("starts_at", iso).gt("ends_at", iso);
        return json(await report());
      },
    },
  },
});
