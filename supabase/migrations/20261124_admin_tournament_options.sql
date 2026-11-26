-- Copa Max · opciones de fechas activas y copas de cierre.
alter table public.tournaments add column if not exists round_count smallint not null default 18 check (round_count between 1 and 60);
alter table public.tournaments add column if not exists active_round smallint not null default 1 check (active_round between 1 and 60);

-- Compatibilidad para instalaciones que tienen torneos pero todavía no ejecutaron la sección de copas del schema.
create table if not exists public.postseason_cups (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  cup_type text not null,
  champion_team_id uuid references public.teams(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tournament_id,cup_type)
);
create table if not exists public.postseason_cup_entries (
  id uuid primary key default gen_random_uuid(),
  cup_id uuid not null references public.postseason_cups(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  seed smallint not null default 1,
  unique (cup_id,team_id)
);
create table if not exists public.postseason_cup_matches (
  id uuid primary key default gen_random_uuid(),
  cup_id uuid not null references public.postseason_cups(id) on delete cascade,
  round_number smallint not null,
  match_number smallint not null,
  scheduled_date date,
  scheduled_time time,
  home_team_id uuid not null references public.teams(id),
  away_team_id uuid not null references public.teams(id),
  home_score smallint,
  away_score smallint,
  winner_team_id uuid references public.teams(id) on delete set null,
  venue text,
  unique (cup_id,round_number,match_number)
);
alter table public.postseason_cups drop constraint if exists postseason_cups_cup_type_check;
alter table public.postseason_cups add constraint postseason_cups_cup_type_check check (length(trim(cup_type)) between 2 and 40);
