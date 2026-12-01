begin;

create table if not exists public.movies (
  id text primary key,
  title text not null,
  synopsis_uk text not null,
  original_title text not null,
  release_year smallint not null check (release_year between 1888 and 2200),
  director text not null,
  duration_minutes smallint not null check (duration_minutes > 0),
  genres_uk text[] not null default '{}',
  cast_uk text[] not null default '{}',
  official_url text not null,
  format_label text not null,
  age_rating text not null,
  release_status text not null default 'У прокаті',
  poster_path text not null,
  hero_path text not null,
  trailer_video_id text not null,
  trailer_clip_start_seconds smallint not null default 0,
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.movie_showtimes (
  id text primary key,
  movie_id text not null references public.movies(id) on delete cascade,
  showtime_key text not null check (showtime_key in ('morning', 'day', 'evening', 'late')),
  starts_at time not null,
  price_uah numeric(10, 2) not null check (price_uah >= 0),
  hall_number smallint not null check (hall_number between 1 and 4),
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  unique (movie_id, showtime_key),
  unique (movie_id, starts_at)
);

create table if not exists public.seat_layout (
  seat_id text primary key,
  row_number smallint not null check (row_number between 1 and 8),
  seat_number smallint not null,
  seat_type text not null check (seat_type in ('standard', 'vip')),
  display_label text not null,
  unique (row_number, seat_number)
);

create table if not exists public.showtime_seats (
  showtime_id text not null references public.movie_showtimes(id) on delete cascade,
  seat_id text not null references public.seat_layout(seat_id) on delete cascade,
  is_available boolean not null default false,
  primary key (showtime_id, seat_id)
);

create index if not exists movie_showtimes_schedule_idx
  on public.movie_showtimes (movie_id, sort_order, starts_at);
create index if not exists showtime_seats_available_idx
  on public.showtime_seats (showtime_id, seat_id) where is_available;

alter table public.movies enable row level security;
alter table public.movie_showtimes enable row level security;
alter table public.seat_layout enable row level security;
alter table public.showtime_seats enable row level security;

revoke all on public.movies, public.movie_showtimes, public.seat_layout, public.showtime_seats from anon, authenticated;
grant select on public.movies, public.movie_showtimes, public.seat_layout, public.showtime_seats to anon, authenticated;
grant select on public.movies, public.movie_showtimes, public.seat_layout, public.showtime_seats to service_role;

drop policy if exists "Anyone can read active movies" on public.movies;
create policy "Anyone can read active movies" on public.movies
  for select to anon, authenticated using (is_active = true);
drop policy if exists "Anyone can read active showtimes" on public.movie_showtimes;
create policy "Anyone can read active showtimes" on public.movie_showtimes
  for select to anon, authenticated using (is_active = true);
drop policy if exists "Anyone can read seat layout" on public.seat_layout;
create policy "Anyone can read seat layout" on public.seat_layout
  for select to anon, authenticated using (true);
drop policy if exists "Anyone can read available showtime seats" on public.showtime_seats;
create policy "Anyone can read available showtime seats" on public.showtime_seats
  for select to anon, authenticated using (is_available = true);

insert into public.movies (
  id, title, synopsis_uk, original_title, release_year, director, duration_minutes,
  genres_uk, cast_uk, official_url, format_label, age_rating, poster_path, hero_path,
  trailer_video_id, trailer_clip_start_seconds, sort_order
)
values
  ('dune', 'Дюна: Частина друга', 'Пол Атрейдес приєднується до фременів на пустельній планеті Арракіс. Між коханням, помстою та відповідальністю за майбутнє він мусить знайти власний шлях.', 'Dune: Part Two', 2024, 'Дені Вільнев', 166, array['Фантастика', 'пригоди'], array['Тімоті Шаламе', 'Зендея', 'Ребекка Фергюсон', 'Хав’єр Бардем', 'Остін Батлер', 'Флоренс П’ю'], 'https://www.warnerbros.com/movies/dune-part-two', 'IMAX', '12+', 'dune/poster.jpg', 'dune/hero.jpg', 'ygtS6q3EL7Y', 30, 1),
  ('interstellar', 'Інтерстеллар', 'Команда дослідників вирушає за межі Сонячної системи, щоб знайти новий дім для людства. Космічна подорож стає історією про час, родину та силу зв’язку між близькими.', 'Interstellar', 2014, 'Крістофер Нолан', 169, array['Фантастика', 'драма'], array['Меттью Макконахі', 'Енн Гетевей', 'Джессіка Честейн', 'Майкл Кейн', 'Маккензі Фой', 'Джон Літгоу'], 'https://www.warnerbros.it/scheda-film/genere-fantascienza/interstellar/', 'IMAX', '12+', 'interstellar/poster.jpg', 'interstellar/hero.jpg', '_DQ-lqOhwIM', 40, 2),
  ('inside-out', 'Думками навиворіт 2', 'Райлі дорослішає, і в її внутрішньому світі з’являються нові емоції. Радість та її друзі намагаються зрозуміти зміни й допомогти дівчині прийняти себе.', 'Inside Out 2', 2024, 'Келсі Манн', 96, array['Анімація', 'сімейний'], array['Емі Полер', 'Мая Гоук', 'Філліс Сміт', 'Льюїс Блек', 'Тоні Гейл', 'Ліза Лапіра'], 'https://movies.disney.com/inside-out-2', '3D', '0+', 'inside-out/poster.jpg', 'inside-out/hero.jpg', '71Tq0CCCZdE', 25, 3),
  ('batman', 'Бетмен', 'Бетмен розслідує серію загадкових злочинів у Ґотемі. Пошук відповідей відкриває таємниці міста й змушує його переосмислити власну роль у боротьбі за справедливість.', 'The Batman', 2022, 'Метт Рівз', 176, array['Бойовик', 'детектив'], array['Роберт Паттінсон', 'Зої Кравіц', 'Пол Дано', 'Джеффрі Райт', 'Енді Серкіс', 'Колін Фаррелл'], 'https://www.dc.com/movies/the-batman-2022', '2D', '16+', 'batman/poster.jpg', 'batman/hero.jpg', 'zC6-H-EcEmU', 35, 4),
  ('grand-hotel', 'Готель «Ґранд Будапешт»', 'Консьєрж Ґустав та молодий портьє Зеро опиняються в центрі пригод навколо спадщини й викраденої картини. Історія легендарного готелю поєднує гумор, дружбу та ностальгію.', 'The Grand Budapest Hotel', 2014, 'Вес Андерсон', 100, array['Комедія', 'пригоди'], array['Рейф Файнс', 'Тоні Револорі', 'Сірша Ронан', 'Едрієн Броуді', 'Віллем Дефо', 'Тільда Свінтон'], 'https://www.searchlightpictures.com/thegrandbudapesthotel', '2D', '16+', 'grand-hotel/poster.jpg', 'grand-hotel/hero.jpg', '1Fg5iWmQjwk', 30, 5),
  ('avatar', 'Аватар: Шлях води', 'Джейк Саллі та Нейтірі захищають свою родину й шукають прихистку серед морського народу Пандори. На них чекає знайомство з океаном та нові випробування.', 'Avatar: The Way of Water', 2022, 'Джеймс Кемерон', 192, array['Фантастика', 'пригоди'], array['Сем Вортінгтон', 'Зої Салдана', 'Сіґурні Вівер', 'Стівен Ленґ', 'Кейт Вінслет', 'Кліфф Кертіс'], 'https://www.avatar.com/movies/avatar-the-way-of-water', '3D', '12+', 'avatar/poster.jpg', 'avatar/hero.jpg', 'y9DDxUZL3mU', 40, 6)
on conflict (id) do update set
  title = excluded.title,
  synopsis_uk = excluded.synopsis_uk,
  original_title = excluded.original_title,
  release_year = excluded.release_year,
  director = excluded.director,
  duration_minutes = excluded.duration_minutes,
  genres_uk = excluded.genres_uk,
  cast_uk = excluded.cast_uk,
  official_url = excluded.official_url,
  format_label = excluded.format_label,
  age_rating = excluded.age_rating,
  release_status = excluded.release_status,
  poster_path = excluded.poster_path,
  hero_path = excluded.hero_path,
  trailer_video_id = excluded.trailer_video_id,
  trailer_clip_start_seconds = excluded.trailer_clip_start_seconds,
  sort_order = excluded.sort_order,
  is_active = true,
  updated_at = now();

alter table public.products
  add column if not exists movie_id text references public.movies(id) on delete set null;
update public.products set movie_id = case
  when id like 'avatar-%' then 'avatar'
  when id like 'batman-%' then 'batman'
  when id like 'dune-%' then 'dune'
  when id like 'grand-hotel-%' then 'grand-hotel'
  when id like 'inside-out-%' then 'inside-out'
  when id like 'interstellar-%' then 'interstellar'
  else movie_id
end;

insert into public.seat_layout (seat_id, row_number, seat_number, seat_type, display_label)
select
  'r' || row_number || '-s' || seat_number,
  row_number,
  seat_number,
  'standard',
  format('Ряд %s, місце %s (звичайне)', row_number, seat_number)
from generate_series(1, 6) as row_series(row_number)
cross join generate_series(1, 10) as seat_series(seat_number)
union all
select
  'r' || row_number || '-s' || seat_number,
  row_number,
  seat_number,
  'vip',
  format('Ряд %s, місце %s (VIP-диван)', row_number, seat_number)
from generate_series(7, 8) as row_series(row_number)
cross join generate_series(1, 4) as seat_series(seat_number)
on conflict (seat_id) do update set
  row_number = excluded.row_number,
  seat_number = excluded.seat_number,
  seat_type = excluded.seat_type,
  display_label = excluded.display_label;

insert into public.movie_showtimes (id, movie_id, showtime_key, starts_at, price_uah, hall_number, sort_order)
values
  ('dune-morning', 'dune', 'morning', '10:30', 200, 2, 1),
  ('dune-day', 'dune', 'day', '14:00', 210, 3, 2),
  ('dune-evening', 'dune', 'evening', '18:30', 220, 1, 3),
  ('dune-late', 'dune', 'late', '21:15', 240, 4, 4),
  ('interstellar-morning', 'interstellar', 'morning', '10:30', 230, 2, 1),
  ('interstellar-day', 'interstellar', 'day', '14:00', 240, 3, 2),
  ('interstellar-evening', 'interstellar', 'evening', '19:00', 250, 1, 3),
  ('interstellar-late', 'interstellar', 'late', '21:15', 270, 4, 4),
  ('inside-out-morning', 'inside-out', 'morning', '10:30', 160, 2, 1),
  ('inside-out-day', 'inside-out', 'day', '14:00', 170, 3, 2),
  ('inside-out-evening', 'inside-out', 'evening', '16:15', 180, 1, 3),
  ('inside-out-late', 'inside-out', 'late', '21:15', 200, 4, 4),
  ('batman-morning', 'batman', 'morning', '10:30', 180, 2, 1),
  ('batman-day', 'batman', 'day', '14:00', 190, 3, 2),
  ('batman-evening', 'batman', 'evening', '20:45', 200, 1, 3),
  ('batman-late', 'batman', 'late', '21:15', 220, 4, 4),
  ('grand-hotel-morning', 'grand-hotel', 'morning', '10:30', 150, 2, 1),
  ('grand-hotel-day', 'grand-hotel', 'day', '14:00', 160, 3, 2),
  ('grand-hotel-evening', 'grand-hotel', 'evening', '17:00', 170, 1, 3),
  ('grand-hotel-late', 'grand-hotel', 'late', '21:15', 190, 4, 4),
  ('avatar-morning', 'avatar', 'morning', '10:30', 220, 2, 1),
  ('avatar-day', 'avatar', 'day', '14:00', 230, 3, 2),
  ('avatar-evening', 'avatar', 'evening', '21:15', 240, 1, 3),
  ('avatar-late', 'avatar', 'late', '22:00', 260, 4, 4)
on conflict (id) do update set
  movie_id = excluded.movie_id,
  showtime_key = excluded.showtime_key,
  starts_at = excluded.starts_at,
  price_uah = excluded.price_uah,
  hall_number = excluded.hall_number,
  sort_order = excluded.sort_order,
  is_active = true;

with available(movie_id, seat_ids) as (
  values
    ('avatar', array['r1-s1','r1-s3','r1-s5','r2-s2','r2-s4','r2-s6','r2-s8','r3-s5','r3-s7','r3-s9','r4-s1','r4-s8','r4-s10','r5-s2','r5-s4','r6-s1','r6-s3','r6-s5','r6-s7','r8-s2']::text[]),
    ('batman', array['r1-s3','r1-s5','r2-s8','r4-s1','r5-s4','r6-s7','r8-s2']::text[]),
    ('dune', array['r1-s1','r1-s3','r1-s5','r1-s6','r1-s8','r1-s10','r2-s2','r2-s4','r2-s6','r2-s8','r2-s9','r3-s1','r3-s3','r3-s5','r3-s7','r3-s9','r4-s1','r4-s2','r4-s4','r4-s6','r4-s8','r4-s10','r5-s2','r5-s4','r5-s5','r5-s7','r5-s9','r6-s1','r6-s3','r6-s5','r6-s7','r6-s10','r7-s2','r7-s4','r8-s2','r8-s3']::text[]),
    ('grand-hotel', array['r1-s1','r1-s3','r1-s5','r1-s10','r2-s2','r2-s4','r2-s6','r2-s8','r3-s3','r3-s5','r3-s7','r3-s9','r4-s1','r4-s6','r4-s8','r4-s10','r5-s2','r5-s4','r5-s9','r6-s1','r6-s3','r6-s5','r6-s7','r7-s2','r7-s4','r8-s2']::text[]),
    ('inside-out', array['r1-s1','r1-s2','r1-s3','r1-s4','r1-s5','r1-s6','r1-s8','r1-s10','r2-s2','r2-s4','r2-s5','r2-s6','r2-s7','r2-s8','r2-s9','r3-s1','r3-s3','r3-s5','r3-s7','r3-s8','r3-s9','r3-s10','r4-s1','r4-s2','r4-s4','r4-s6','r4-s8','r4-s10','r5-s1','r5-s2','r5-s3','r5-s4','r5-s5','r5-s7','r5-s9','r6-s1','r6-s3','r6-s4','r6-s5','r6-s6','r6-s7','r6-s8','r6-s10','r7-s2','r7-s4','r8-s1','r8-s2','r8-s3']::text[]),
    ('interstellar', array['r1-s1','r1-s3','r1-s5','r2-s4','r2-s6','r2-s8','r3-s7','r3-s9','r4-s1','r4-s10','r5-s2','r5-s4','r6-s3','r6-s5','r6-s7','r8-s2']::text[])
)
insert into public.showtime_seats (showtime_id, seat_id, is_available)
select
  showtime.id,
  seat.seat_id,
  seat.seat_id = any(available.seat_ids)
from public.movie_showtimes as showtime
join available using (movie_id)
cross join public.seat_layout as seat
on conflict (showtime_id, seat_id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('movie-media', 'movie-media', true, 5242880, array['image/jpeg'])
on conflict (id) do update set
  public = true,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can read movie media" on storage.objects;
create policy "Public can read movie media" on storage.objects
  for select to anon, authenticated using (bucket_id = 'movie-media');

notify pgrst, 'reload schema';
commit;
