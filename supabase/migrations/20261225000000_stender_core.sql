-- Stender core tables: profiles, free hours, chavruta requests, sessions,
-- blocks and reports.
-- Row level security is on for every table: each learner can change only
-- their own rows, and sees only requests and sessions they are part of.
-- Safeguarding: 18+ only, men and women matched only when both opt in,
-- blocks hide people both ways and stop requests, reports go to admins.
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
  birth_date  date not null,
  -- 'same' = same gender only (default); 'any' = open to men and women.
  -- A man and a woman are matched only when both chose 'any'.
  match_preference text not null default 'same' check (match_preference in ('same', 'any')),
  is_banned   boolean not null default false,   -- set by admins after a report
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

-- 18 and over only. A trigger, because CHECK cannot use today's date.
create or replace function public.require_adult() returns trigger
language plpgsql as $$
begin
  if new.birth_date > (current_date - interval '18 years') then
    raise exception 'Stender is for learners aged 18 and over';
  end if;
  return new;
end $$;
drop trigger if exists profiles_require_adult on public.profiles;
create trigger profiles_require_adult before insert or update of birth_date on public.profiles
  for each row execute function public.require_adult();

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

-- ---------- blocks ----------
create table if not exists public.blocks (
  blocker     uuid not null references public.profiles (id) on delete cascade,
  blocked     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);

-- ---------- reports ----------
create table if not exists public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter    uuid not null references public.profiles (id) on delete cascade,
  reported    uuid not null references public.profiles (id) on delete cascade,
  session_id  uuid references public.sessions (id) on delete set null,
  reason      text not null check (reason in
              ('inappropriate', 'harassment', 'underage', 'fake_profile', 'spam', 'other')),
  details     text check (char_length(details) <= 1000),
  status      text not null default 'open' check (status in ('open', 'reviewed', 'actioned')),
  created_at  timestamptz not null default now(),
  check (reporter <> reported)
);

-- True when either learner has blocked the other. Security definer so the
-- policies below can check blocks without letting anyone read the table.
create or replace function public.is_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() in (a, b) and exists (
    select 1 from public.blocks
    where (blocker = a and blocked = b) or (blocker = b and blocked = a)
  )
$$;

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

-- ---------- API access ----------
-- New Supabase projects may not expose new tables to the app automatically,
-- so grant it here. Row security below still decides which rows each learner sees.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles, public.availability, public.chavruta_requests,
  public.sessions, public.blocks, public.reports
  to authenticated;

-- ---------- row level security ----------
alter table public.profiles          enable row level security;
alter table public.availability      enable row level security;
alter table public.chavruta_requests enable row level security;
alter table public.sessions          enable row level security;
alter table public.blocks            enable row level security;
alter table public.reports           enable row level security;

-- Profiles: signed-in learners can read active, unbanned profiles of people
-- they have not blocked and who have not blocked them; each writes only their own.
create policy "profiles readable by signed-in learners" on public.profiles
  for select to authenticated using (
    id = auth.uid()
    or (is_active and not is_banned and not public.is_blocked(auth.uid(), id))
  );
create policy "insert own profile" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "update own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
-- Learners cannot ban or unban anyone, themselves included: only admins
-- (service role) may set is_banned.
create or replace function public.protect_ban_flag() returns trigger
language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.is_banned := false;
    elsif new.is_banned is distinct from old.is_banned then
      raise exception 'Only admins can change is_banned';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_protect_ban on public.profiles;
create trigger profiles_protect_ban before insert or update on public.profiles
  for each row execute function public.protect_ban_flag();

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
  for insert to authenticated with check (
    from_user = auth.uid() and status = 'pending'
    and not public.is_blocked(from_user, to_user)
  );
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

-- Blocks: you see and manage only your own.
create policy "see own blocks" on public.blocks
  for select to authenticated using (blocker = auth.uid());
create policy "block as yourself" on public.blocks
  for insert to authenticated with check (blocker = auth.uid());
create policy "unblock your own blocks" on public.blocks
  for delete to authenticated using (blocker = auth.uid());

-- Reports: learners can file one and see their own; only admins (service
-- role, which bypasses row security) read and act on the queue.
create policy "file reports as yourself" on public.reports
  for insert to authenticated with check (reporter = auth.uid() and status = 'open');
create policy "see own reports" on public.reports
  for select to authenticated using (reporter = auth.uid());
