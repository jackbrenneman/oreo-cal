-- Oreo Advent Calendar schema.
-- Paste this whole file into Supabase: SQL Editor -> New query -> Run.
-- Then set the admin password (see the bottom of this file).
--
-- Security model: Row Level Security is ON for every table with NO policies,
-- so the public (anon) key cannot read or write tables directly. The browser
-- only talks to the functions below, which enforce the rules:
--   * a day opens for guessing at midnight Eastern on Dec <day>
--   * other people's names are visible once you've guessed; their guesses
--     become visible at 8 PM Eastern
--   * the real answer is only returned after 8 PM Eastern, and only to a
--     name that has guessed that day

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- tables

create table if not exists public.days (
  day     int primary key check (day between 1 and 24),
  answer  text
);

insert into public.days (day)
select generate_series(1, 24)
on conflict do nothing;

create table if not exists public.guesses (
  id          bigint generated always as identity primary key,
  day         int not null references public.days(day),
  name        text not null check (length(name) between 1 and 40),
  name_key    text not null,            -- lower(trim(name)) so "Jack" = "jack "
  guess       text not null check (length(guess) between 1 and 200),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (day, name_key)
);

create table if not exists public.settings (
  key    text primary key,
  value  text not null
);

alter table public.days     enable row level security;
alter table public.guesses  enable row level security;
alter table public.settings enable row level security;

-- ---------------------------------------------------------------- helpers

-- The year the calendar runs. Change this if you reuse it next year.
create or replace function public.cal_year() returns int
language sql stable as $$ select 2026 $$;

create or replace function public.day_opens_at(p_day int) returns timestamptz
language sql stable as $$
  select make_timestamptz(public.cal_year(), 12, p_day, 0, 0, 0, 'America/New_York')
$$;

create or replace function public.day_reveals_at(p_day int) returns timestamptz
language sql stable as $$
  select make_timestamptz(public.cal_year(), 12, p_day, 20, 0, 0, 'America/New_York')
$$;

create or replace function public.norm_name(p_name text) returns text
language sql immutable as $$ select lower(regexp_replace(trim(p_name), '\s+', ' ', 'g')) $$;

create or replace function public.check_admin(p_password text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare h text;
begin
  select value into h from settings where key = 'admin_password_hash';
  if h is null or p_password is null or crypt(p_password, h) <> h then
    raise exception 'Wrong admin password' using errcode = '28P01';
  end if;
end $$;

-- ---------------------------------------------------------------- public API

-- Overview for the calendar grid: which days are open and which this name has guessed.
create or replace function public.get_overview(p_name text)
returns table (day int, is_open boolean, is_revealed boolean, has_guessed boolean, guess_count int)
language sql stable security definer set search_path = public as $$
  select d.day,
         now() >= day_opens_at(d.day),
         now() >= day_reveals_at(d.day),
         exists (select 1 from guesses g where g.day = d.day and g.name_key = norm_name(p_name)),
         (select count(*)::int from guesses g where g.day = d.day)
  from days d
  order by d.day
$$;

-- Everything the day view needs, filtered by the rules above.
create or replace function public.get_day(p_day int, p_name text)
returns json
language plpgsql stable security definer set search_path = public as $$
declare
  v_key       text := norm_name(p_name);
  v_mine      guesses;
  v_revealed  boolean := now() >= day_reveals_at(p_day);
  v_answer    text;
  v_others    json;
begin
  if p_day is null or p_day < 1 or p_day > 24 then
    raise exception 'Invalid day';
  end if;

  select * into v_mine from guesses where day = p_day and name_key = v_key;

  if v_mine.id is not null then
    select coalesce(json_agg(json_build_object(
             'name', g.name,
             'guess', case when v_revealed then g.guess end
           ) order by g.created_at), '[]'::json)
      into v_others
      from guesses g where g.day = p_day;

    if v_revealed then
      select answer into v_answer from days where day = p_day;
    end if;
  end if;

  return json_build_object(
    'day',          p_day,
    'opens_at',     day_opens_at(p_day),
    'reveals_at',   day_reveals_at(p_day),
    'is_open',      now() >= day_opens_at(p_day),
    'is_revealed',  v_revealed,
    'my_guess',     v_mine.guess,
    'guesses',      v_others,       -- null until you've guessed
    'answer',       v_answer        -- null unless guessed AND revealed AND set
  );
end $$;

-- Create or update this name's guess for a day.
create or replace function public.submit_guess(p_day int, p_name text, p_guess text)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if p_day is null or p_day < 1 or p_day > 24 then
    raise exception 'Invalid day';
  end if;
  if now() < day_opens_at(p_day) then
    raise exception 'Day % is not open yet', p_day;
  end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_guess), '') = '' then
    raise exception 'Name and guess are required';
  end if;

  insert into guesses (day, name, name_key, guess)
  values (p_day, trim(p_name), norm_name(p_name), trim(p_guess))
  on conflict (day, name_key)
  do update set guess = excluded.guess, name = excluded.name, updated_at = now();
end $$;

-- ---------------------------------------------------------------- admin API

create or replace function public.admin_list(p_password text)
returns table (day int, answer text, guess_count int)
language plpgsql stable security definer set search_path = public as $$
begin
  perform check_admin(p_password);
  return query
    select d.day, d.answer, (select count(*)::int from guesses g where g.day = d.day)
    from days d order by d.day;
end $$;

create or replace function public.admin_set_answer(p_password text, p_day int, p_answer text)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform check_admin(p_password);
  update days set answer = nullif(trim(p_answer), '') where day = p_day;
end $$;

-- ---------------------------------------------------------------- permissions

revoke all on function public.check_admin(text) from public, anon, authenticated;

grant execute on function public.get_overview(text)                 to anon, authenticated;
grant execute on function public.get_day(int, text)                 to anon, authenticated;
grant execute on function public.submit_guess(int, text, text)      to anon, authenticated;
grant execute on function public.admin_list(text)                   to anon, authenticated;
grant execute on function public.admin_set_answer(text, int, text)  to anon, authenticated;

-- ---------------------------------------------------------------- admin password
-- Run this ONCE (in a separate query) with your own password, then share it
-- only with the calendar maker:
--
--   insert into public.settings (key, value)
--   values ('admin_password_hash', extensions.crypt('CHANGE-ME', extensions.gen_salt('bf')))
--   on conflict (key) do update set value = excluded.value;
