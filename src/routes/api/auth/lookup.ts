import { createFileRoute } from "@tanstack/react-router";
import { NAME_RE, findPlayerByName, json } from "@/lib/arcade-auth.server";

export const Route = createFileRoute("/api/auth/lookup")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const name = new URL(request.url).searchParams.get("name")?.trim().toLowerCase() ?? "";
        if (!NAME_RE.test(name)) return json({ valid: false, exists: false });
        return json({ valid: true, exists: !!(await findPlayerByName(name)) });
      },
    },
  },
});
