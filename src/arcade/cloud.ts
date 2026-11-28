/**
 * Cloud layer: accounts, cloud saves, devices and the stable leaderboard key.
 *
 * Accounts are plain player name + password (no email) and live server-side,
 * so the same account can be used on ANY device — after any game update — as
 * long as the password is known. The signing key is stored once per player in
 * the database, which keeps every player's identity on the global (Nostr)
 * leaderboard stable across devices and updates.
 */

export interface ArcadeAccount {
  id: string;
  name: string;
  role: 'player' | 'admin';
  createdAt: number;
}

export type CloudSave = Record<string, unknown>;

export interface DeviceInfo {
  token: string;
  label: string;
  current: boolean;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
}

export type LoginResult =
  | { status: 'signed-in'; account: ArcadeAccount }
  | { status: 'needs-account'; message: string };

let active: ArcadeAccount | null = null;
let signingKey = '';
let activeDevices: DeviceInfo[] = [];
const pending = new Map<string, { accountId: string; mode: 'normal' | 'hardcore'; save: CloudSave }>();
let saving: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

export const getActiveAccount = () => active;
export const getActiveDevices = () => activeDevices;
export function getSigningKey(id: string) {
  if (!active || active.id !== id || !signingKey) throw new Error('Please sign in again to connect the leaderboard.');
  return signingKey;
}

export const profileStorageKey = (id: string, mode: string) => `one-in-a-zillion:v1:account:${id}:${mode}`;
const dirtyStorageKey = (id: string, mode: string) => `zillion:pending:${id}:${mode}`;

function saveStatus(message: string) {
  window.dispatchEvent(new CustomEvent('cloud-save-status', { detail: message }));
}

async function apiJson(path: string, init?: RequestInit): Promise<{ status: number; body: any }> {
  try {
    const res = await fetch(path, { credentials: 'same-origin', ...init });
    let body: any = null;
    try { body = await res.json(); } catch { body = null; }
    return { status: res.status, body };
  } catch {
    return { status: 0, body: null };
  }
}

export function queueCloudSave(key: string, save: CloudSave) {
  const account = active;
  if (!account || !save || typeof save !== 'object' || Array.isArray(save)) return;
  const mode = save['mode'];
  if (mode !== 'normal' && mode !== 'hardcore') return;
  if (key !== profileStorageKey(account.id, mode)) return;
  pending.set(key, { accountId: account.id, mode, save });
  try { localStorage.setItem(dirtyStorageKey(account.id, mode), '1'); } catch { /* private mode */ }
  clearTimeout(timer);
  timer = setTimeout(() => { void flushCloudSaves(); }, 500);
}

export async function flushCloudSaves(): Promise<void> {
  if (saving) {
    try { await saving; } catch { return; }
    if (pending.size) return flushCloudSaves();
    return;
  }
  const batch = [...pending.entries()];
  if (!batch.length) return;
  saving = (async () => {
    for (const [key, item] of batch) {
      const { status } = await apiJson('/api/saves', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: item.mode, save: item.save }),
      });
      if (status === 401) throw new Error('Your session expired. Please sign in again.');
      if (status === 0) {
        saveStatus('Cloud save pending · progress is safe on this device.');
        throw new Error('No connection to Cloud. Your progress is safe on this device.');
      }
      if (status >= 400) {
        saveStatus('Cloud save pending · progress is safe on this device.');
        throw new Error('Your latest progress has not reached Cloud yet. Please try again when connected.');
      }
      if (pending.get(key) === item) {
        pending.delete(key);
        try { localStorage.removeItem(dirtyStorageKey(item.accountId, item.mode)); } catch { /* ignore */ }
      }
    }
    saveStatus('');
  })();
  try { await saving; } catch { /* Keep the queue and cache for an online retry. */ }
  finally { saving = null; }
}

/* ---------- profile restore ---------- */

interface MePayload {
  account: ArcadeAccount;
  key: string;
  saves: Record<string, CloudSave>;
  devices?: DeviceInfo[];
}

function normalizeAccount(raw: any): ArcadeAccount {
  return {
    id: String(raw?.id ?? ''),
    name: String(raw?.name ?? 'player'),
    role: raw?.role === 'admin' ? 'admin' : 'player',
    createdAt: Number.isFinite(raw?.createdAt) ? raw.createdAt : 0,
  };
}

/** Writes the account's cloud saves into this device and marks it active. */
function hydrateLocal(rawAccount: any, key: string, rawSaves: unknown, devices?: DeviceInfo[]): ArcadeAccount {
  const account = normalizeAccount(rawAccount);
  signingKey = key;
  active = account;
  if (Array.isArray(devices)) activeDevices = devices;
  const saves = (rawSaves && typeof rawSaves === 'object' ? rawSaves : {}) as Record<string, CloudSave>;
  for (const mode of ['normal', 'hardcore'] as const) {
    const storageKey = profileStorageKey(account.id, mode);
    const cloud = saves[mode];
    const cached = localStorage.getItem(storageKey);
    if (cached && localStorage.getItem(dirtyStorageKey(account.id, mode))) {
      try { queueCloudSave(storageKey, JSON.parse(cached) as CloudSave); } catch { /* Fall back to the last Cloud save. */ }
    } else if (cloud) {
      localStorage.setItem(storageKey, JSON.stringify(cloud));
    } else {
      // Only a brand-new account inherits this browser's guest progress.
      const guest = localStorage.getItem(`one-in-a-zillion:v1:${mode}`);
      if (guest) { localStorage.setItem(storageKey, guest); try { queueCloudSave(storageKey, JSON.parse(guest) as CloudSave); } catch { /* ignore */ } }
      else localStorage.removeItem(storageKey);
    }
  }
  return account;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function looksLikeMePayload(body: any): body is MePayload {
  return !!body?.account && typeof body.key === 'string';
}

/** GET /api/auth/me, retrying short network/server hiccups. */
async function fetchMePayload(): Promise<MePayload | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { status, body } = await apiJson('/api/auth/me');
      if (status === 200 && body?.signedIn) {
        if (looksLikeMePayload(body)) return body as MePayload;
        return null; // signed out for real
      }
      if (status > 0 && status < 500) return null; // 4xx: not signed in
      if (attempt < 2) await sleep(400 * (attempt + 1));
    } catch {
      if (attempt < 2) await sleep(400 * (attempt + 1));
    }
  }
  return null;
}

/**
 * Restores the session (if any) plus the account's cloud saves.
 * Called on page load and after sign in / sign up.
 */
export async function loadCloudAccount(): Promise<ArcadeAccount | null> {
  const payload = await fetchMePayload();
  if (!payload) {
    active = null;
    signingKey = '';
    activeDevices = [];
    return null;
  }
  return hydrateLocal(payload.account, payload.key, payload.saves, payload.devices);
}

/* ---------- account actions ---------- */

/**
 * Sign in. Returns 'needs-account' when the name is unknown, so the form can
 * offer to create it right away.
 */
export async function loginCloud(username: string, password: string, remember = true): Promise<LoginResult> {
  const { status, body } = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, remember }),
  });
  if (status === 404 || body?.needsAccount) {
    return { status: 'needs-account', message: 'No account with that name yet.' };
  }
  if (status === 0) throw new Error('No connection. Check your internet and try again.');
  if (status >= 400) throw new Error(body?.error ?? 'Could not sign in. Please try again.');
  // The login response already carries the full profile — no second request.
  if (looksLikeMePayload(body)) {
    hydrateLocal(body.account, body.key, body.saves, body.devices);
    return { status: 'signed-in', account: active as ArcadeAccount };
  }
  const account = await loadCloudAccount();
  if (!account) throw new Error('Signed in, but the profile could not be loaded. Please try again.');
  return { status: 'signed-in', account };
}

/** Create an account in one step: a name and a password. */
export async function signupCloud(username: string, password: string, remember = true): Promise<ArcadeAccount> {
  const { status, body } = await apiJson('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, remember }),
  });
  if (status === 0) throw new Error('No connection. Check your internet and try again.');
  if (status >= 400) throw new Error(body?.error ?? 'Could not create the account. Please try again.');
  if (looksLikeMePayload(body)) return hydrateLocal(body.account, body.key, body.saves, body.devices);
  const account = await loadCloudAccount();
  if (!account) throw new Error('Account created, but the session could not be restored. Please sign in.');
  return account;
}

/** Is this name already taken? (Instant database check.) */
export async function lookupPlayerName(name: string): Promise<{ valid: boolean; exists: boolean }> {
  const clean = name.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,16}$/.test(clean)) return { valid: false, exists: false };
  const { status, body } = await apiJson(`/api/auth/lookup?name=${encodeURIComponent(clean)}`);
  if (status !== 200) return { valid: true, exists: false };
  return { valid: !!body?.valid, exists: !!body?.exists };
}

/** The devices signed in to this account right now. */
export async function loadDevices(): Promise<DeviceInfo[]> {
  const { status, body } = await apiJson('/api/auth/devices');
  if (status !== 200 || !Array.isArray(body?.devices)) return activeDevices;
  activeDevices = body.devices as DeviceInfo[];
  return activeDevices;
}

/** Sign out every other device, keeping this one signed in. */
export async function revokeOtherDevices(): Promise<number> {
  const { status, body } = await apiJson('/api/auth/devices', { method: 'DELETE' });
  if (status !== 200) throw new Error(body?.error ?? 'Could not sign out the other devices.');
  activeDevices = (body?.devices as DeviceInfo[]) ?? [];
  return typeof body?.revoked === 'number' ? body.revoked : 0;
}

export async function signOutCloud() {
  await flushCloudSaves();
  if (pending.size) throw new Error('Your Cloud save is still pending. Reconnect before signing out, or download a save file first.');
  await apiJson('/api/auth/logout', { method: 'POST' });
  active = null;
  signingKey = '';
  activeDevices = [];
}

export async function changePasswordCloud(current: string, next: string): Promise<void> {
  const { status, body } = await apiJson('/api/auth/password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ current, next }),
  });
  if (status >= 400) throw new Error(body?.error ?? 'Could not change the password. Please try again.');
}
