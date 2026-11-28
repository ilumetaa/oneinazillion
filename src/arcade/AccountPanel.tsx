import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  changePasswordCloud,
  loadDevices,
  loginCloud,
  lookupPlayerName,
  revokeOtherDevices,
  signOutCloud,
  signupCloud,
  type ArcadeAccount,
  type DeviceInfo,
} from './cloud';

interface Props {
  account: ArcadeAccount | null;
  onAuthChanged: (account: ArcadeAccount | null) => void;
}

type NameState = 'idle' | 'checking' | 'new' | 'exists' | 'invalid';

function ago(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  const m = Math.floor(diff / 60_000);
  if (m < 1) return 'JUST NOW';
  if (m < 60) return `${m} MIN AGO`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} H AGO`;
  const d = Math.floor(h / 24);
  return `${d} DAY${d > 1 ? 'S' : ''} AGO`;
}

/**
 * The whole account system in one card: a player name and a password.
 * No email, no verification, no third-party login — the name and the password
 * are the account, and they work on every device.
 */
export function AccountPanel({ account, onAuthChanged }: Props) {
  const [mode, setMode] = useState<'login' | 'create'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [nameState, setNameState] = useState<NameState>('idle');
  const [changeOpen, setChangeOpen] = useState(false);
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNext, setPwNext] = useState('');
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const lookTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pwRef = useRef<HTMLInputElement | null>(null);

  /* Live name check: instant, database-backed, no relay round-trip. */
  useEffect(() => {
    const name = username.trim().toLowerCase();
    clearTimeout(lookTimer.current);
    if (!name) { setNameState('idle'); return; }
    if (!/^[a-z0-9_]{3,16}$/.test(name)) { setNameState('invalid'); return; }
    setNameState('checking');
    lookTimer.current = setTimeout(() => {
      void lookupPlayerName(name).then((res) => {
        setNameState(res.valid ? (res.exists ? 'exists' : 'new') : 'invalid');
      }).catch(() => setNameState('idle'));
    }, 280);
    return () => clearTimeout(lookTimer.current);
  }, [username]);

  const openDevices = useCallback(async () => {
    setDevicesOpen(true);
    try { setDevices(await loadDevices()); } catch { /* the list is cosmetic */ }
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const name = username.trim().toLowerCase();
    setBusy(true); setError(''); setNote('');
    try {
      if (!/^[a-z0-9_]{3,16}$/.test(name)) {
        throw new Error('Use 3–16 letters, numbers or underscores for the player name.');
      }
      if (!password) throw new Error('Enter your password.');
      if (mode === 'create') {
        if (password.length < 4) throw new Error('Password needs at least 4 characters.');
        const created = await signupCloud(name, password, remember);
        onAuthChanged(created);
        setPassword('');
        setNote('ACCOUNT READY. YOUR RUN NOW FOLLOWS THIS PASSWORD TO EVERY DEVICE.');
        return;
      }
      const result = await loginCloud(name, password, remember);
      if (result.status === 'needs-account') {
        // No account with that name yet: offer to create it in one click.
        setMode('create');
        setNote('NEW NAME — PRESS CREATE ACCOUNT TO START YOUR RUN. NO EMAIL, NO VERIFICATION.');
        pwRef.current?.focus();
        return;
      }
      onAuthChanged(result.account);
      setPassword('');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Could not connect. Please try again.';
      // A taken name while creating sends the player straight back to sign in.
      if (mode === 'create' && /taken/i.test(message)) {
        setMode('login');
        setNote('THAT NAME IS TAKEN — SIGN IN WITH YOUR PASSWORD.');
      } else {
        setError(message);
      }
    } finally { setBusy(false); }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      await changePasswordCloud(pwCurrent, pwNext);
      setPwCurrent(''); setPwNext(''); setChangeOpen(false);
      setNote('PASSWORD UPDATED. USE IT ON ANY DEVICE FROM NOW ON.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change the password.');
    } finally { setBusy(false); }
  }

  /* ---------- signed in ---------- */
  if (account) {
    const others = devices.filter((d) => !d.current).length;
    return (
      <div className="account-bar">
        <div className={`account-session${account.role === 'admin' ? ' is-admin' : ''}`}>
          <div className="account-copy">
            <b>{account.name.toUpperCase()}</b>
            <span>Signed in · saves and leaderboard sync to every device</span>
          </div>
          <Button variant="arcade" size="arcade" className="btn btn-sm" disabled={busy}
            onClick={() => { setChangeOpen((v) => !v); setDevicesOpen(false); setError(''); setNote(''); }}>
            {changeOpen ? 'CLOSE' : 'PASSWORD'}
          </Button>
          <Button variant="arcade" size="arcade" className="btn btn-sm" disabled={busy}
            onClick={() => { void openDevices(); setChangeOpen(false); setError(''); setNote(''); }}>
            {devicesOpen ? 'CLOSE' : `DEVICES${others ? ` (${others + 1})` : ''}`}
          </Button>
          <Button variant="arcade" size="arcade" className="btn btn-sm account-signout" disabled={busy}
            onClick={async () => {
              setBusy(true); setError('');
              try { await signOutCloud(); onAuthChanged(null); setDevices([]); }
              catch (e) { setError(e instanceof Error ? e.message : 'Could not sign out.'); }
              finally { setBusy(false); }
            }}>
            SIGN OUT
          </Button>

          {changeOpen && (
            <form className="account-pw-form" onSubmit={changePassword}>
              <label>CURRENT PASSWORD<input type="password" value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} autoComplete="current-password" maxLength={72} required placeholder="CURRENT" /></label>
              <label>NEW PASSWORD<input type="password" value={pwNext} onChange={(e) => setPwNext(e.target.value)} autoComplete="new-password" minLength={4} maxLength={72} required placeholder="AT LEAST 4" /></label>
              <Button variant="arcade" size="arcade" type="submit" className="btn btn-sm btn-gold" disabled={busy}>{busy ? 'SAVING' : 'UPDATE PASSWORD'}</Button>
            </form>
          )}

          {devicesOpen && (
            <div className="account-devices">
              <div className="account-devices-head">SIGNED IN ON {devices.length} DEVICE{devices.length === 1 ? '' : 'S'}</div>
              {devices.length === 0 && <p className="account-devices-empty">LOADING…</p>}
              {devices.map((d) => (
                <div key={d.token} className={`account-device${d.current ? ' is-current' : ''}`}>
                  <b>{d.label}</b>
                  <span>{d.current ? 'THIS DEVICE' : `LAST SEEN ${ago(d.lastSeenAt)}`}</span>
                </div>
              ))}
              {others > 0 && (
                <Button variant="arcade" size="arcade" type="button" className="btn btn-sm btn-red" disabled={busy}
                  onClick={async () => {
                    setBusy(true); setError('');
                    try {
                      const n = await revokeOtherDevices();
                      setDevices(await loadDevices());
                      setNote(`${n} OTHER DEVICE${n === 1 ? '' : 'S'} SIGNED OUT.`);
                    } catch (e) { setError(e instanceof Error ? e.message : 'Could not sign out the other devices.'); }
                    finally { setBusy(false); }
                  }}>
                  SIGN OUT OTHER DEVICES
                </Button>
              )}
            </div>
          )}

          {error && <p className="account-error" role="alert">{error}</p>}
          {note && <p className="account-note" role="status">{note}</p>}
        </div>
      </div>
    );
  }

  /* ---------- signed out: one card, name + password ---------- */
  const creating = mode === 'create';
  return (
    <div className="account-bar">
      <form className={`account-form cloud-account-form${creating ? ' is-create' : ''}`} onSubmit={submit}>
        <div className="account-form-head">
          <b>{creating ? 'CREATE ACCOUNT' : 'SIGN IN'}</b>
          <span>PLAYER NAME + PASSWORD · NO EMAIL, NO VERIFICATION</span>
        </div>

        <label>
          PLAYER NAME
          <input
            value={username}
            onChange={(e) => { setUsername(e.target.value.replace(/[^A-Za-z0-9_]/g, '')); setError(''); }}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={16}
            minLength={3}
            required
            placeholder="3–16 CHARACTERS"
          />
        </label>

        <label>
          PASSWORD
          <input
            ref={pwRef}
            type="password"
            value={password}
            onChange={(e) => { setPassword(e.target.value); setError(''); }}
            autoComplete={creating ? 'new-password' : 'current-password'}
            minLength={creating ? 4 : 1}
            maxLength={72}
            required
            placeholder={creating ? 'PICK ONE' : 'YOUR PASSWORD'}
          />
        </label>

        <div className="account-actions">
          <Button variant="arcade" size="arcade" type="submit" className="btn btn-sm btn-gold" disabled={busy}>
            {busy ? 'WORKING' : creating ? 'CREATE' : 'SIGN IN'}
          </Button>
          <Button variant="arcade" size="arcade" type="button" className="btn btn-sm" disabled={busy}
            onClick={() => { setMode(creating ? 'login' : 'create'); setError(''); setNote(''); }}>
            {creating ? 'SIGN IN' : 'CREATE'}
          </Button>
        </div>

        <div className="account-meta">
          <span className={`account-name-state is-${nameState}`} aria-live="polite">
            {nameState === 'checking' ? 'CHECKING NAME…'
              : nameState === 'new' ? 'FREE NAME — CREATE IT'
                : nameState === 'exists' ? 'NAME TAKEN — SIGN IN'
                  : nameState === 'invalid' ? '3–16 LETTERS, NUMBERS, _'
                    : ''}
          </span>
          <label className="account-remember">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span>KEEP ME SIGNED IN HERE</span>
          </label>
        </div>

        {error && <p className="account-error" role="alert">{error}</p>}
        {note && <p className="account-note" role="status">{note}</p>}
      </form>
    </div>
  );
}
