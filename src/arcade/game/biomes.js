/**
 * Biomes: global weather events.
 *
 * Every so often the weather turns. While a biome is active, every number a
 * player earns is MUTATED by it (its value is multiplied, e.g. SNOWY gives
 * FROZEN ×1.2), and each roll has a small chance to land one of that biome's
 * exclusive rarities, which can never be found anywhere else.
 *
 * The schedule is deterministic: it is derived from the clock alone, so every
 * player on every device sees the same weather at the same moment, with no
 * server state at all. A developer override (zzzk) can start an event for
 * everyone; the server hands that out alongside the schedule.
 *
 * This file is shared by the server (route handlers) and the browser, so it
 * must stay free of DOM or Node-only APIs.
 *
 * The leaderboard is untouched: it still ranks raw digits only.
 */

/** Length of one weather slot. Each slot holds at most one event. */
export const SLOT_MS = 10 * 60 * 1000;
/** Share of slots that carry an event (0–100). */
const EVENT_CHANCE = 55;
const SEED = 0x5eed1e5;

export const CLEAR = {
    id: 'clear',
    name: 'CLEAR SKIES',
    verb: 'The sky is calm.',
    mutation: null,
    mult: 1,
    color: '#ffa94d',
    hi: '#ffe0b0',
    lo: '#7a3d12',
    weather: 'none',
    weight: 0,
    icon: 'sun',
    rarities: [],
};

/**
 * The biomes. `weight` sets how often each one is picked when an event fires;
 * `mult` is the value mutation every earned number receives in that biome.
 * Exclusive rarities: `odds` is 1-in-N per roll, `mult` multiplies the payout.
 */
export const BIOMES = [
    {
        id: 'rainy',
        name: 'RAINY',
        verb: 'Rain is pouring down.',
        arrive: 'STORM CLOUDS ROLL IN',
        mutation: 'SOAKED',
        mult: 1.25,
        color: '#5aa9ff',
        hi: '#c4e3ff',
        lo: '#1d3f80',
        weather: 'rain',
        weight: 30,
        icon: 'rain',
        rarities: [
            { id: 'drizzle', name: 'DRIZZLE', odds: 30, mult: 4, hint: 'A soft patter that only falls in the rain.' },
            { id: 'monsoon', name: 'MONSOON', odds: 600, mult: 60, hint: 'The whole sky empties onto one number.' },
        ],
    },
    {
        id: 'snowy',
        name: 'SNOWY',
        verb: 'Snow is falling.',
        arrive: 'A BLIZZARD SETS IN',
        mutation: 'FROZEN',
        mult: 1.2,
        color: '#bfe8ff',
        hi: '#ffffff',
        lo: '#4f7fa8',
        weather: 'snow',
        weight: 28,
        icon: 'snow',
        rarities: [
            { id: 'frostbite', name: 'FROSTBITE', odds: 30, mult: 4, hint: 'Digits so cold they bite back.' },
            { id: 'glacier', name: 'GLACIER', odds: 600, mult: 60, hint: 'Ten thousand years of ice in one roll.' },
        ],
    },
    {
        id: 'windy',
        name: 'WINDY',
        verb: 'Strong winds are blowing.',
        arrive: 'THE WIND PICKS UP',
        mutation: 'GUSTED',
        mult: 1.3,
        color: '#9cf5c9',
        hi: '#e8fff4',
        lo: '#2a8a63',
        weather: 'wind',
        weight: 22,
        icon: 'wind',
        rarities: [
            { id: 'zephyr', name: 'ZEPHYR', odds: 35, mult: 5, hint: 'A gentle breeze carries it in.' },
            { id: 'cyclone', name: 'CYCLONE', odds: 700, mult: 75, hint: 'Born in the eye of the storm.' },
        ],
    },
    {
        id: 'sandstorm',
        name: 'SANDSTORM',
        verb: 'A sandstorm is raging.',
        arrive: 'THE DUNES START TO MOVE',
        mutation: 'SANDBLASTED',
        mult: 1.5,
        color: '#f2c26b',
        hi: '#fff0c9',
        lo: '#8a5a1c',
        weather: 'sand',
        weight: 14,
        icon: 'sand',
        rarities: [
            { id: 'dune', name: 'DUNE', odds: 40, mult: 6, hint: 'Shaped grain by grain by the desert wind.' },
            { id: 'pharaoh', name: 'PHARAOH', odds: 900, mult: 100, hint: 'Unearthed from a buried tomb.' },
        ],
    },
    {
        id: 'hellfire',
        name: 'HELLFIRE',
        verb: 'The ground is burning.',
        arrive: 'THE SKY TURNS RED',
        mutation: 'SCORCHED',
        mult: 2,
        color: '#ff5a3d',
        hi: '#ffc2a8',
        lo: '#6b0f12',
        weather: 'embers',
        weight: 7,
        icon: 'flame',
        rarities: [
            { id: 'inferno', name: 'INFERNO', odds: 45, mult: 8, hint: 'Forged in the flames below.' },
            { id: 'brimstone', name: 'BRIMSTONE', odds: 1200, mult: 180, hint: 'Sulphur, smoke and pure luck.' },
        ],
    },
    {
        id: 'starfall',
        name: 'STARFALL',
        verb: 'Stars are falling from the sky.',
        arrive: 'THE STARS BEGIN TO FALL',
        mutation: 'STARLIT',
        mult: 2.5,
        color: '#b98cff',
        hi: '#ffe9ff',
        lo: '#3a22a0',
        weather: 'stars',
        weight: 5,
        icon: 'starfall',
        rarities: [
            { id: 'comet', name: 'COMET', odds: 50, mult: 10, hint: 'A streak of light that never comes twice.' },
            { id: 'supernova', name: 'SUPERNOVA', odds: 1500, mult: 250, hint: 'A dying star collapses into your digits.' },
        ],
    },
    {
        id: 'glitched',
        name: 'GLITCHED',
        verb: 'Reality is c0rrupt3d.',
        arrive: 'ERR: WEATHER NOT FOUND',
        mutation: 'CORRUPTED',
        mult: 5,
        color: '#00ff9c',
        hi: '#ff00d4',
        lo: '#007a4b',
        weather: 'glitch',
        weight: 1,
        icon: 'glitch',
        rarities: [
            { id: 'error', name: 'ERROR', odds: 60, mult: 25, hint: 'The game was not supposed to let this happen.' },
            { id: 'fatal', name: 'FATAL', odds: 3000, mult: 1000, hint: 'A crash that pays out.' },
        ],
    },
];

export const ALL_BIOMES = [CLEAR, ...BIOMES];
const BY_ID = Object.fromEntries(ALL_BIOMES.map((b) => [b.id, b]));
export const biomeById = (id) => BY_ID[id] ?? CLEAR;
export const isBiomeId = (id) => typeof id === 'string' && id !== 'clear' && !!BY_ID[id];

/** Every exclusive rarity, with a back-reference to its biome. */
export const BIOME_RARITIES = BIOMES.flatMap((b, bi) => b.rarities.map((r, ri) => ({ ...r, biome: b.id, biomeIndex: bi, grade: ri })));
const RARITY_BY_ID = Object.fromEntries(BIOME_RARITIES.map((r) => [r.id, r]));
export const biomeRarityById = (id) => RARITY_BY_ID[id] ?? null;

/* ---------- deterministic schedule ---------- */

/** 32-bit integer hash (lowbias32). Same answer on every device. */
function hash(n) {
    let x = (n ^ SEED) >>> 0;
    x ^= x >>> 16;
    x = Math.imul(x, 0x7feb352d) >>> 0;
    x ^= x >>> 15;
    x = Math.imul(x, 0x846ca68b) >>> 0;
    x ^= x >>> 16;
    return x >>> 0;
}

const TOTAL_WEIGHT = BIOMES.reduce((a, b) => a + b.weight, 0);
function pickBiome(roll) {
    let r = roll % TOTAL_WEIGHT;
    for (const b of BIOMES) {
        if (r < b.weight)
            return b;
        r -= b.weight;
    }
    return BIOMES[0];
}

/** The event (if any) scheduled in a given slot. */
export function eventInSlot(slot) {
    if (hash(slot * 3 + 1) % 100 >= EVENT_CHANCE)
        return null;
    const biome = pickBiome(hash(slot * 7 + 2));
    const offset = (hash(slot * 13 + 3) % 181) * 1000; // 0–3 min into the slot
    const length = (240 + (hash(slot * 17 + 4) % 181)) * 1000; // 4–7 min long
    const startsAt = slot * SLOT_MS + offset;
    return { biome: biome.id, startsAt, endsAt: startsAt + length, forced: false };
}

/** The scheduled biome at time `t` (ms since epoch). */
export function scheduledAt(t) {
    const slot = Math.floor(t / SLOT_MS);
    const e = eventInSlot(slot);
    if (e && t >= e.startsAt && t < e.endsAt)
        return e;
    return null;
}

/** The next scheduled event that starts after `t`. */
export function nextScheduledAfter(t) {
    const first = Math.floor(t / SLOT_MS);
    for (let slot = first; slot < first + 200; slot++) {
        const e = eventInSlot(slot);
        if (e && e.startsAt > t)
            return e;
    }
    return null;
}

/**
 * The full weather report at time `t`. `override` is an optional developer
 * event ({ biome, startsAt, endsAt }) that wins over the schedule.
 *
 * @param {number} t
 * @param {{ biome: string, startsAt: number, endsAt: number } | null} [override]
 */
export function weatherAt(t, override = null) {
    const forced = override && t >= override.startsAt && t < override.endsAt && isBiomeId(override.biome)
        ? { biome: override.biome, startsAt: override.startsAt, endsAt: override.endsAt, forced: true }
        : null;
    const current = forced ?? scheduledAt(t);
    const after = current ? current.endsAt : t;
    const next = nextScheduledAfter(after);
    return {
        now: t,
        current: current ?? { biome: 'clear', startsAt: 0, endsAt: next ? next.startsAt : t + SLOT_MS, forced: false },
        next: next ? { startsAt: next.startsAt } : null,
    };
}

/* ---------- roll helpers ---------- */

/**
 * Chance that a roll lands one of the biome's exclusive rarities. Luck helps a
 * little (square root, capped) so it stays a rare treat even for maxed runs;
 * Hardcore always rolls at ×1.
 */
export function biomeLuckFactor(luck, mode) {
    if (mode === 'hardcore')
        return 1;
    return Math.min(4, Math.sqrt(Math.max(1, luck)));
}

/**
 * Rolls a biome's exclusive rarities. The rarest one is checked first, so a
 * lucky roll is never "downgraded" to the common exclusive.
 */
export function rollBiomeRarity(biomeId, luck, mode, rand = Math.random) {
    const biome = biomeById(biomeId);
    if (!biome.rarities.length)
        return null;
    const f = biomeLuckFactor(luck, mode);
    const ordered = [...biome.rarities].sort((a, b) => b.odds - a.odds);
    for (const r of ordered) {
        if (rand() < f / r.odds)
            return biomeRarityById(r.id);
    }
    return null;
}

/** "1 in 600" style label for an odds value, after luck. */
export function oddsLabel(odds, luck = 1, mode = 'normal') {
    const f = biomeLuckFactor(luck, mode);
    return `1 IN ${Math.max(1, Math.round(odds / f)).toLocaleString('en-US')}`;
}

export function formatCountdown(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r.toString().padStart(2, '0')}`;
}
