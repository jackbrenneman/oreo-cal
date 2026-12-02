-- Points: the admin awards each guess 0–1 points (decimals allowed, e.g. 0.5).
-- Run this in Supabase (SQL Editor -> New query -> Run) AFTER schema.sql.
-- Safe to run more than once.
--
-- Who sees what:
--   * a guess's points are shown with everyone's guesses, i.e. after 8 PM ET
--     to people who guessed that day
--   * the standings only count days whose 8 PM reveal has passed

alter table public.guesses
  add column if not exists points numeric(3,2)
  check (points is null or (points >= 0 and points <= 1));

-- ---------------------------------------------------------------- public API

-- Same as before, plus each guess's points (once revealed) and your own points.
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
             'name',   g.name,
             'guess',  case when v_revealed then g.guess end,
             'points', case when v_revealed then g.points end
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
    'my_points',    case when v_revealed then v_mine.points end,
    'guesses',      v_others,       -- null until you've guessed
    'answer',       v_answer        -- null unless guessed AND revealed AND set
  );
end $$;

-- Same as before, but changing your guess clears any points it was awarded.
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
  do update set guess = excluded.guess,
                name = excluded.name,
                points = case when guesses.guess = excluded.guess then guesses.points end,
                updated_at = now();
end $$;

-- Running totals, counting only days whose answer has been revealed.
create or replace function public.get_leaderboard()
returns table (name text, total numeric, days_scored int)
language sql stable security definer set search_path = public as $$
  select (array_agg(g.name order by g.updated_at desc))[1],
         sum(g.points),
         count(*)::int
  from guesses g
  where g.points is not null
    and now() >= day_reveals_at(g.day)
  group by g.name_key
  order by sum(g.points) desc, (array_agg(g.name order by g.updated_at desc))[1]
$$;

-- ---------------------------------------------------------------- admin API

create or replace function public.admin_day_guesses(p_password text, p_day int)
returns table (id bigint, name text, guess text, points numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform check_admin(p_password);
  return query
    select g.id, g.name, g.guess, g.points
    from guesses g where g.day = p_day
    order by g.created_at;
end $$;

-- p_points = null clears the score.
create or replace function public.admin_set_points(p_password text, p_guess_id bigint, p_points numeric)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform check_admin(p_password);
  if p_points is not null and (p_points < 0 or p_points > 1) then
    raise exception 'Points must be between 0 and 1';
  end if;
  update guesses set points = round(p_points, 2) where id = p_guess_id;
end $$;

-- ---------------------------------------------------------------- permissions

grant execute on function public.get_leaderboard()                              to anon, authenticated;
grant execute on function public.admin_day_guesses(text, int)                   to anon, authenticated;
grant execute on function public.admin_set_points(text, bigint, numeric)        to anon, authenticated;
