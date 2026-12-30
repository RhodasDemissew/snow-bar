-- Snow Stack tables. Safe to run more than once.
create table if not exists players (
  id uuid primary key default gen_random_uuid(),
  telegram_id text not null unique,
  chat_id text,
  phone_sealed text not null,          -- encrypted, see api/_lib/phone.js
  nickname text not null,
  named boolean not null default false, -- false until the player picks a nickname
  hidden boolean not null default false,
  blocked boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists players_nickname on players (lower(nickname));

create table if not exists sessions (
  token_hash text primary key,
  player_id uuid not null references players (id) on delete cascade,
  expires_at timestamptz not null
);

create table if not exists runs (
  id uuid primary key default gen_random_uuid(),
  seed integer not null,
  player_id uuid references players (id) on delete cascade,
  guest_hash text,
  week text not null,                  -- the Monday it started, Addis time (YYYY-MM-DD)
  started_at timestamptz not null,
  finished_at timestamptz,
  score integer,
  landed integer,
  floor integer,
  perfects integer,
  flags text not null default ''
);
create index if not exists runs_ranking on runs (week, player_id, score desc, finished_at) where score is not null;
create index if not exists runs_guest on runs (guest_hash) where guest_hash is not null;

create table if not exists winners (
  week text not null,
  place integer not null check (place between 1 and 3),
  player_id uuid references players (id) on delete set null,
  score integer not null,
  code text not null unique,
  notified boolean not null default false,
  confirmed_at timestamptz not null,
  given_at timestamptz,
  cancelled_at timestamptz,
  primary key (week, place),
  unique (week, player_id)
);

-- Blocks and recent wins, kept under one-way fingerprints of the Telegram ID and phone number
-- so that deleting an account and signing up again doesn't clear them.
create table if not exists marks (
  who text not null,
  reason text not null check (reason in ('blocked', 'won')),
  week text not null default '',       -- the week won
  primary key (who, reason, week)
);

create table if not exists rate_limits (
  key text not null,
  slot timestamptz not null,
  hits integer not null default 1,
  primary key (key, slot)
);
