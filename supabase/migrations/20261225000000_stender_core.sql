-- Stender core tables: profiles, free hours, chavruta requests, sessions.
-- Row level security is on for every table: each learner can change only
-- their own rows, and sees only requests and sessions they are part of.
-- Field names match src/matching/matching.ts (LearnerProfile, WeeklySlot).
--
-- Apply with the Supabase CLI (`supabase db push`) or paste into the SQL editor.

create extension if not exists "pgcrypto";

-- ---------- profiles ----------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  avatar_url  text,
  gender      text not null check (gender in ('male', 'female')),
  level       text not null default 'beginner'
              check (level in ('beginner', 'intermediate', 'advanced')),
  languages   text[] not null default '{}',
  topics      text[] not null default '{}',
  timezone    text not null default 'UTC',
  bio         text check (char_length(bio) <= 300),
  is_active   boolean not null default true,   -- false hides the learner from matching
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------- weekly free hours (learner's own time zone) ----------
create table if not exists public.availability (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  day         smallint not null check (day between 0 and 6),   -- 0 = Sunday
  start_time  time not null,
  end_time    time not null,   -- earlier than start_time means it runs past midnight
  created_at  timestamptz not null default now()
);
create index if not exists availability_user_idx on public.availability (user_id);

-- ---------- chavruta requests ----------
create table if not exists public.chavruta_requests (
  id          uuid primary key default gen_random_uuid(),
  from_user   uuid not null references public.profiles (id) on delete cascade,
  to_user     uuid not null references public.profiles (id) on delete cascade,
  topic       text,
  message     text check (char_length(message) <= 500),
  status      text not null default 'pending'
              check (status in ('pending', 'accepted', 'passed', 'cancelled')),
  created_at  timestamptz not null default now(),
  responded_at timestamptz,
  check (from_user <> to_user)
);
create unique index if not exists one_open_request_per_pair
  on public.chavruta_requests (from_user, to_user) where status = 'pending';

-- ---------- sessions ----------
create table if not exists public.sessions (
  id          uuid primary key default gen_random_uuid(),
  user_a      uuid not null references public.profiles (id) on delete cascade,
  user_b      uuid not null references public.profiles (id) on delete cascade,
  request_id  uuid references public.chavruta_requests (id) on delete set null,
  topic       text,
  text_ref    text,               -- Sefaria reference, e.g. "Berakhot 2a"
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  room_id     text,
  status      text not null default 'scheduled'
              check (status in ('scheduled', 'live', 'complete', 'cancelled')),
  created_at  timestamptz not null default now(),
  check (user_a <> user_b),
  check (ends_at > starts_at)
);
create index if not exists sessions_user_a_idx on public.sessions (user_a, starts_at);
create index if not exists sessions_user_b_idx on public.sessions (user_b, starts_at);

-- ---------- keep updated_at fresh ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;
drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------- row level security ----------
alter table public.profiles          enable row level security;
alter table public.availability      enable row level security;
alter table public.chavruta_requests enable row level security;
alter table public.sessions          enable row level security;

-- Profiles: signed-in learners can read active profiles (needed to suggest
-- chavrutas); each learner writes only their own.
create policy "profiles readable by signed-in learners" on public.profiles
  for select to authenticated using (is_active or id = auth.uid());
create policy "insert own profile" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "update own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Free hours: readable by signed-in learners for matching; writable only by owner.
create policy "availability readable by signed-in learners" on public.availability
  for select to authenticated using (true);
create policy "manage own availability" on public.availability
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Requests: only the two people involved can see one. The sender creates and
-- cancels; the receiver accepts or passes.
create policy "see own requests" on public.chavruta_requests
  for select to authenticated using (auth.uid() in (from_user, to_user));
create policy "send requests as yourself" on public.chavruta_requests
  for insert to authenticated with check (from_user = auth.uid() and status = 'pending');
create policy "respond or cancel own requests" on public.chavruta_requests
  for update to authenticated using (auth.uid() in (from_user, to_user))
  with check (
    (to_user = auth.uid() and status in ('accepted', 'passed'))
    or (from_user = auth.uid() and status = 'cancelled')
  );

-- Sessions: only the two chavrutas can see, book or change a session.
create policy "see own sessions" on public.sessions
  for select to authenticated using (auth.uid() in (user_a, user_b));
create policy "book sessions you are in" on public.sessions
  for insert to authenticated with check (auth.uid() in (user_a, user_b));
create policy "change sessions you are in" on public.sessions
  for update to authenticated using (auth.uid() in (user_a, user_b))
  with check (auth.uid() in (user_a, user_b));
