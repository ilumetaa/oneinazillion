import { useSyncExternalStore } from 'react';
import { biomeById, weatherAt } from './biomes';

/**
 * Live weather for the browser.
 *
 * The schedule itself is computed locally from a server-synced clock, so
 * transitions land on the exact second for every player without polling. A
 * light poll (every 20 s) picks up developer-triggered events.
 */
const POLL_MS = 20_000;

let offset = 0; // serverNow - Date.now()
let override = null; // developer event, when one is running
let synced = false;
let snapshot = null;
let lastKey = '';
let timer = 0;
let poller = 0;
let inflight = null;
const listeners = new Set();

export const serverNow = () => Date.now() + offset;

function compute() {
    const t = serverNow();
    const w = weatherAt(t, override);
    const biome = biomeById(w.current.biome);
    return {
        synced,
        biome,
        id: biome.id,
        active: biome.id !== 'clear',
        forced: !!w.current.forced,
        startsAt: w.current.startsAt,
        endsAt: w.current.endsAt,
        remaining: Math.max(0, w.current.endsAt - t),
        nextIn: w.next ? Math.max(0, w.next.startsAt - t) : null,
    };
}

function emit(force = false) {
    const next = compute();
    const key = `${next.id}|${next.forced}|${Math.ceil(next.remaining / 1000)}|${next.nextIn === null ? '' : Math.ceil(next.nextIn / 1000)}|${next.synced}`;
    if (!force && key === lastKey)
        return;
    const prevId = snapshot?.id;
    lastKey = key;
    snapshot = next;
    listeners.forEach((l) => l());
    if (prevId !== undefined && prevId !== next.id && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('biome-change', { detail: { from: prevId, to: next.id } }));
    }
}

/** Pull the server's report (clock + developer override). */
export function refreshBiome() {
    if (typeof fetch === 'undefined')
        return Promise.resolve();
    if (inflight)
        return inflight;
    const sent = Date.now();
    inflight = fetch('/api/biome', { cache: 'no-store', credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : null))
        .then((body) => {
            if (!body || typeof body.now !== 'number')
                return;
            const got = Date.now();
            offset = body.now + (got - sent) / 2 - got;
            const cur = body.current;
            override = cur && cur.forced ? { biome: cur.biome, startsAt: cur.startsAt, endsAt: cur.endsAt } : null;
            synced = true;
            emit(true);
        })
        .catch(() => { /* offline: the local schedule keeps running */ })
        .finally(() => { inflight = null; });
    return inflight;
}

function start() {
    if (timer || typeof window === 'undefined')
        return;
    void refreshBiome();
    timer = window.setInterval(() => {
        const before = snapshot?.id;
        emit();
        // Re-check with the server right when an event ends or starts.
        if (snapshot && before !== snapshot.id)
            void refreshBiome();
    }, 1000);
    poller = window.setInterval(() => void refreshBiome(), POLL_MS);
    window.addEventListener('focus', onFocus);
}
function stop() {
    window.clearInterval(timer);
    window.clearInterval(poller);
    timer = 0;
    poller = 0;
    window.removeEventListener('focus', onFocus);
}
const onFocus = () => void refreshBiome();

function subscribe(l) {
    listeners.add(l);
    start();
    return () => {
        listeners.delete(l);
        if (!listeners.size)
            stop();
    };
}
function current() {
    if (!snapshot)
        snapshot = compute();
    return snapshot;
}

/** The biome right now (used by the roll logic). */
export const getBiomeNow = () => compute();
/** Live view of the weather. */
export const useBiome = () => useSyncExternalStore(subscribe, current, current);

/* ---------- developer controls (zzzk) ---------- */

async function adminCall(method, body) {
    const res = await fetch('/api/biome', {
        method,
        credentials: 'same-origin',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok)
        throw new Error(data?.error ?? 'The weather server refused the request.');
    await refreshBiome();
    return data;
}
/** Starts a biome for every player worldwide. */
export const startBiomeEvent = (biome, minutes) => adminCall('POST', { biome, minutes });
/** Ends the developer event; the regular schedule resumes. */
export const endBiomeEvent = () => adminCall('DELETE');
