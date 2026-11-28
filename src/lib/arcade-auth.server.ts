// Port of the original Next.js lib/auth.ts + lib/account-api.ts onto Lovable Cloud.
// Username + password accounts with server-side sessions in an httpOnly cookie.
import { scrypt } from "@noble/hashes/scrypt";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const SESSION_COOKIE = "zillion_session";
export const SESSION_TTL_LONG = 60 * 60 * 24 * 90;
export const SESSION_TTL_SHORT = 60 * 60 * 24;
export const NAME_RE = /^[a-z0-9_]{3,16}$/i;
export const PASSWORD_MIN = 4;
export const PASSWORD_MAX = 72;

const db = () => supabaseAdmin;

function randomHex(n: number): string {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return bytesToHex(b);
}

/* ---------- password hashing (scrypt, per-user salt; same format as the original) ---------- */
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export function hashPassword(password: string): string {
  const salt = randomHex(16);
  const hash = scrypt(password, hexToBytes(salt), { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, dkLen: SCRYPT.keylen });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt}$${bytesToHex(hash)}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, N, r, p, saltHex, hashHex] = parts as [string, string, string, string, string, string];
  let actual: Uint8Array;
  const expected = hexToBytes(hashHex);
  try {
    actual = scrypt(password, hexToBytes(saltHex), { N: Number(N), r: Number(r), p: Number(p), dkLen: expected.length });
  } catch {
    return false;
  }
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i]! ^ expected[i]!;
  return diff === 0;
}

/* ---------- request helpers ---------- */
export function clientIp(req: Request): string {
  return (
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "local"
  );
}

export function currentToken(req: Request): string | null {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === SESSION_COOKIE) return decodeURIComponent(v.join("=")) || null;
  }
  return null;
}

function cookieAttrs(maxAge: number): string {
  return `Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${maxAge}`;
}
export const sessionCookie = (token: string, remember = true) =>
  `${SESSION_COOKIE}=${token}; ${cookieAttrs(remember ? SESSION_TTL_LONG : SESSION_TTL_SHORT)}`;
export const clearCookie = () => `${SESSION_COOKIE}=; ${cookieAttrs(0)}`;

export function json(body: unknown, status = 200, setCookie?: string): Response {
  const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store" });
  if (setCookie) headers.append("Set-Cookie", setCookie);
  return new Response(JSON.stringify(body), { status, headers });
}

/* ---------- sessions ---------- */
export function deviceLabel(userAgent: string): string {
  if (!userAgent) return "UNKNOWN DEVICE";
  const s = userAgent.toLowerCase();
  const os = s.includes("windows") ? "Windows" : s.includes("android") ? "Android"
    : s.includes("iphone") || s.includes("ipad") ? "iOS"
    : s.includes("mac os") || s.includes("macintosh") ? "macOS"
    : s.includes("linux") ? "Linux" : "Unknown OS";
  const browser = s.includes("edg/") ? "Edge" : s.includes("opr/") || s.includes("opera") ? "Opera"
    : s.includes("chrome/") ? "Chrome" : s.includes("firefox/") ? "Firefox"
    : s.includes("safari/") ? "Safari" : "Browser";
  return `${browser} on ${os}`;
}

export async function createSession(playerId: string, opts: { remember?: boolean; userAgent?: string } = {}) {
  const token = randomHex(32);
  const ttl = opts.remember ? SESSION_TTL_LONG : SESSION_TTL_SHORT;
  const { error } = await db().from("sessions").insert({
    token,
    player_id: playerId,
    device_label: deviceLabel(opts.userAgent ?? ""),
    user_agent: (opts.userAgent ?? "").slice(0, 400),
    expires_at: new Date(Date.now() + ttl * 1000).toISOString(),
  });
  if (error) throw new Error(error.message);
  return token;
}

export async function destroySession(token: string) {
  await db().from("sessions").delete().eq("token", token);
}

export async function revokeOtherSessions(playerId: string, keepToken: string): Promise<number> {
  const { data } = await db().from("sessions").delete().eq("player_id", playerId).neq("token", keepToken).select("token");
  return data?.length ?? 0;
}

export async function pruneExpiredSessions() {
  try { await db().from("sessions").delete().lte("expires_at", new Date().toISOString()); } catch { /* housekeeping */ }
}

export async function touchSession(token: string) {
  try { await db().from("sessions").update({ last_seen_at: new Date().toISOString() }).eq("token", token); } catch { /* cosmetic */ }
}

export async function listSessions(playerId: string, currentTok: string) {
  const { data } = await db()
    .from("sessions")
    .select("token, device_label, created_at, last_seen_at, expires_at")
    .eq("player_id", playerId)
    .gte("expires_at", new Date().toISOString())
    .order("last_seen_at", { ascending: false })
    .limit(24);
  return (data ?? []).map((row) => ({
    token: row.token,
    label: row.device_label,
    current: row.token === currentTok,
    createdAt: new Date(row.created_at).getTime(),
    lastSeenAt: new Date(row.last_seen_at).getTime(),
    expiresAt: new Date(row.expires_at).getTime(),
  }));
}

export interface SessionPlayer { id: string; username: string; role: "player" | "admin"; createdAt: Date }

export async function getSessionPlayer(token: string): Promise<SessionPlayer | null> {
  const { data } = await db()
    .from("sessions")
    .select("player_id, players!inner(id, username, role, created_at)")
    .eq("token", token)
    .gte("expires_at", new Date().toISOString())
    .limit(1)
    .maybeSingle();
  const p = data?.players as unknown as { id: string; username: string; role: string; created_at: string } | undefined;
  if (!p) return null;
  return { id: p.id, username: p.username, role: p.role === "admin" ? "admin" : "player", createdAt: new Date(p.created_at) };
}

export async function requirePlayer(req: Request) {
  const token = currentToken(req);
  if (!token) return null;
  const player = await getSessionPlayer(token);
  return player ? { token, player } : null;
}

/* ---------- rate limiting (in-memory, per server instance, as in the original) ---------- */
const attempts = new Map<string, { count: number; resetAt: number }>();
export function allowAttempt(key: string, limit = 30, windowMs = 60_000): boolean {
  const now = Date.now();
  const hit = attempts.get(key);
  if (!hit || hit.resetAt < now) { attempts.set(key, { count: 1, resetAt: now + windowMs }); return true; }
  if (hit.count >= limit) return false;
  hit.count += 1;
  return true;
}
const fails = new Map<string, { count: number; until: number }>();
export function loginBlockSeconds(key: string): number {
  const hit = fails.get(key);
  if (!hit) return 0;
  if (hit.until > Date.now()) return Math.ceil((hit.until - Date.now()) / 1000);
  fails.delete(key);
  return 0;
}
export function noteLoginFailure(key: string): number {
  const now = Date.now();
  const hit = fails.get(key);
  const count = (hit && hit.until > now ? hit.count : 0) + 1;
  const until = now + Math.min(count * 4000, 60_000);
  fails.set(key, { count, until });
  return Math.ceil((until - now) / 1000);
}
export function clearLoginFailures(key: string) { fails.delete(key); }

/* ---------- account payload helpers ---------- */
export function accountJson(player: SessionPlayer) {
  return { id: player.id, name: player.username, role: player.role, createdAt: player.createdAt.getTime() };
}

export async function ensureLeaderboardKey(playerId: string): Promise<string> {
  const { data } = await db().from("leaderboard_keys").select("secret_key").eq("player_id", playerId).maybeSingle();
  if (data) return data.secret_key;
  const key = randomHex(32);
  await db().from("leaderboard_keys").upsert({ player_id: playerId, secret_key: key }, { onConflict: "player_id", ignoreDuplicates: true });
  const { data: re } = await db().from("leaderboard_keys").select("secret_key").eq("player_id", playerId).maybeSingle();
  return re?.secret_key ?? key;
}

export async function saveRowsFor(playerId: string) {
  const { data } = await db().from("game_saves").select("mode, save").eq("player_id", playerId).limit(2);
  return data ?? [];
}

export function savesByMode(rows: Array<{ mode: string; save: unknown }>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const row of rows) out[row.mode] = row.save;
  return out;
}

export async function findPlayerByName(username: string) {
  const { data } = await db().from("players").select("*").eq("username", username).limit(1).maybeSingle();
  return data;
}

export async function readBody<T>(req: Request): Promise<T | null> {
  try { return (await req.json()) as T; } catch { return null; }
}
