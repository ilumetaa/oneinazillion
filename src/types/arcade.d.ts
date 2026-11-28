// The game files are plain JS ported unchanged; these declare the two entry points TS code imports.
declare module "@/arcade/GameShell" {
  const GameShell: () => JSX.Element;
  export default GameShell;
}
declare module "@/arcade/game/biomes" {
  export function isBiomeId(id: unknown): boolean;
  export function weatherAt(t: number, override?: { biome: string; startsAt: number; endsAt: number } | null): unknown;
}
