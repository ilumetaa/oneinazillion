import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

// The game touches window/localStorage on load, so it renders in the browser only (as with next/dynamic ssr:false).
const GameShell = lazy(() => import("@/arcade/GameShell"));

const Loading = () => (
  <main className="arcade-loading" aria-busy="true">
    <h1>ONE IN A ZILLION</h1>
    <p>OPENING THE ARCADE…</p>
  </main>
);

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "One in a Zillion — Pixel Number Arcade" },
      { name: "description", content: "Roll a number, uncover stacking patterns, collect rare tiers, and chase the worldwide leaderboard in Standard or Hardcore mode. No email — sign in with your player name on any device." },
      { property: "og:title", content: "One in a Zillion — Pixel Number Arcade" },
      { property: "og:description", content: "Every digit could be the start of your rarest roll. Play the original pixel-art number-pattern game." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <ClientOnly fallback={<Loading />}>
      <Suspense fallback={<Loading />}>
        <GameShell />
      </Suspense>
    </ClientOnly>
  );
}
