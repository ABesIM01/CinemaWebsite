begin;

-- A booking is scoped to the cinema's local calendar day. New days are created
-- on first read, so there is no scheduled job and yesterday's rows stay intact.
create table if not exists public.daily_showtime_seats (
  show_date date not null,
  showtime_id text not null references public.movie_showtimes(id) on delete cascade,
  seat_id text not null references public.seat_layout(seat_id) on delete cascade,
  is_available boolean not null default true,
  reserved_at timestamptz,
  primary key (show_date, showtime_id, seat_id),
  check (is_available = (reserved_at is null))
);

create index if not exists daily_showtime_seats_available_idx
  on public.daily_showtime_seats (show_date, showtime_id, seat_id)
  where is_available;

create table if not exists public.seat_reservations (
  id uuid primary key,
  show_date date not null,
  showtime_id text not null references public.movie_showtimes(id) on delete cascade,
  seat_ids text[] not null check (cardinality(seat_ids) between 1 and 5),
  created_at timestamptz not null default now()
);

alter table public.daily_showtime_seats enable row level security;
alter table public.seat_reservations enable row level security;

revoke all on public.daily_showtime_seats, public.seat_reservations from anon, authenticated;
grant select on public.daily_showtime_seats to anon, authenticated;
grant all on public.daily_showtime_seats, public.seat_reservations to service_role;

drop policy if exists "Anyone can read today's seat states" on public.daily_showtime_seats;
create policy "Anyone can read today's seat states" on public.daily_showtime_seats
  for select to anon, authenticated
  using (show_date = (now() at time zone 'Europe/Kyiv')::date);

create or replace function public.get_today_seat_states()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_today date := (now() at time zone 'Europe/Kyiv')::date;
  v_states jsonb;
begin
  delete from public.seat_reservations where seat_reservations.show_date < v_today - 7;
  delete from public.daily_showtime_seats where daily_showtime_seats.show_date < v_today - 7;

  insert into public.daily_showtime_seats (show_date, showtime_id, seat_id)
  select v_today, showtime.id, seat.seat_id
  from public.movie_showtimes as showtime
  cross join public.seat_layout as seat
  where showtime.is_active
  on conflict (show_date, showtime_id, seat_id) do nothing;

  select coalesce(jsonb_agg(jsonb_build_object(
    'show_date', state.show_date,
    'showtime_id', state.showtime_id,
    'seat_id', state.seat_id,
    'is_available', state.is_available,
    'reserved_at', state.reserved_at
  ) order by state.showtime_id, state.seat_id), '[]'::jsonb)
  into v_states
  from public.daily_showtime_seats as state
  join public.movie_showtimes as showtime on showtime.id = state.showtime_id and showtime.is_active
  where state.show_date = v_today;
  return jsonb_build_object('states', v_states);
end;
$$;

create or replace function public.reserve_showtime_seats(
  p_reservation_id uuid,
  p_showtime_id text,
  p_seat_ids text[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_today date := (now() at time zone 'Europe/Kyiv')::date;
  v_seat_ids text[];
  v_existing public.seat_reservations%rowtype;
  v_unavailable text[];
begin
  if p_reservation_id is null or p_showtime_id is null
    or p_seat_ids is null or cardinality(p_seat_ids) not between 1 and 5 then
    return jsonb_build_object('ok', false, 'code', 'invalid_order');
  end if;

  select array_agg(selected.seat_id order by selected.seat_id)
  into v_seat_ids
  from (select distinct seat_id from unnest(p_seat_ids) as input(seat_id)) as selected;
  if cardinality(v_seat_ids) <> cardinality(p_seat_ids) then
    return jsonb_build_object('ok', false, 'code', 'duplicate_seats');
  end if;

  if not exists (
    select 1 from public.movie_showtimes
    where id = p_showtime_id and is_active
  ) then
    return jsonb_build_object('ok', false, 'code', 'showtime_unavailable');
  end if;

  if (select count(*) from public.seat_layout where seat_id = any(v_seat_ids)) <> cardinality(v_seat_ids) then
    return jsonb_build_object('ok', false, 'code', 'invalid_seat');
  end if;

  -- Serialize retries with the same idempotency key before checking or writing.
  perform pg_advisory_xact_lock(hashtextextended(p_reservation_id::text, 0));
  select * into v_existing from public.seat_reservations where id = p_reservation_id;
  if found then
    if v_existing.show_date = v_today and v_existing.showtime_id = p_showtime_id and v_existing.seat_ids = v_seat_ids then
      return jsonb_build_object('ok', true, 'show_date', v_existing.show_date,
        'showtime_id', v_existing.showtime_id, 'seat_ids', v_existing.seat_ids, 'replayed', true);
    end if;
    return jsonb_build_object('ok', false, 'code', 'reservation_id_conflict');
  end if;

  insert into public.daily_showtime_seats (show_date, showtime_id, seat_id)
  select v_today, p_showtime_id, seat.seat_id
  from public.seat_layout as seat
  on conflict (show_date, showtime_id, seat_id) do nothing;

  -- Lock in a stable order. This makes competing multi-seat reservations atomic.
  perform state.seat_id
  from public.daily_showtime_seats as state
  where state.show_date = v_today and state.showtime_id = p_showtime_id
    and state.seat_id = any(v_seat_ids)
  order by state.seat_id
  for update;

  select coalesce(array_agg(state.seat_id order by state.seat_id), array[]::text[])
  into v_unavailable
  from public.daily_showtime_seats as state
  where state.show_date = v_today and state.showtime_id = p_showtime_id
    and state.seat_id = any(v_seat_ids) and not state.is_available;
  if cardinality(v_unavailable) > 0 then
    return jsonb_build_object('ok', false, 'code', 'seat_unavailable', 'unavailable_seat_ids', v_unavailable);
  end if;

  update public.daily_showtime_seats as state
  set is_available = false, reserved_at = now()
  where state.show_date = v_today and state.showtime_id = p_showtime_id
    and state.seat_id = any(v_seat_ids);

  insert into public.seat_reservations (id, show_date, showtime_id, seat_ids)
  values (p_reservation_id, v_today, p_showtime_id, v_seat_ids);

  return jsonb_build_object('ok', true, 'show_date', v_today,
    'showtime_id', p_showtime_id, 'seat_ids', v_seat_ids, 'replayed', false);
end;
$$;

revoke all on function public.get_today_seat_states() from public;
revoke all on function public.reserve_showtime_seats(uuid, text, text[]) from public;
grant execute on function public.get_today_seat_states() to anon, authenticated, service_role;
grant execute on function public.reserve_showtime_seats(uuid, text, text[]) to anon, authenticated, service_role;

-- Make row updates available to clients subscribed through Supabase Realtime.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'daily_showtime_seats'
    ) then
    alter publication supabase_realtime add table public.daily_showtime_seats;
  end if;
end;
$$;

-- Seed today's first state as free; future dates are lazily seeded by the read RPC.
insert into public.daily_showtime_seats (show_date, showtime_id, seat_id)
select (now() at time zone 'Europe/Kyiv')::date, showtime.id, seat.seat_id
from public.movie_showtimes as showtime
cross join public.seat_layout as seat
where showtime.is_active
on conflict (show_date, showtime_id, seat_id) do nothing;

notify pgrst, 'reload schema';
commit;
