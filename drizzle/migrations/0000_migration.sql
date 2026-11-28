CREATE TABLE public.players (
  id text PRIMARY KEY,
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'player',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sessions (
  token text PRIMARY KEY,
  player_id text NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  device_label text NOT NULL DEFAULT 'UNKNOWN DEVICE',
  user_agent text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_player_idx ON public.sessions(player_id);
CREATE INDEX sessions_expiry_idx ON public.sessions(expires_at);
CREATE TABLE public.game_saves (
  player_id text NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  mode text NOT NULL,
  save jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, mode)
);
CREATE TABLE public.leaderboard_keys (
  player_id text PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  secret_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.biome_events (
  id serial PRIMARY KEY,
  biome text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX biome_events_window_idx ON public.biome_events(starts_at, ends_at);
CREATE TABLE public.dev_publish_prefs (
  player_id text PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  publish boolean NOT NULL DEFAULT true
);
GRANT ALL ON public.players, public.sessions, public.game_saves, public.leaderboard_keys, public.biome_events, public.dev_publish_prefs TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.biome_events_id_seq TO service_role;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_saves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leaderboard_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.biome_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dev_publish_prefs ENABLE ROW LEVEL SECURITY;