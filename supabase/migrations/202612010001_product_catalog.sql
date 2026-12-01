begin;

create table if not exists public.products (
  id text primary key,
  name text not null,
  description text not null default '',
  category text not null,
  price numeric(10, 2) not null check (price >= 0),
  currency text not null default 'UAH' check (char_length(currency) = 3),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_catalog_order_idx
  on public.products (is_active, sort_order, name);

alter table public.products enable row level security;
revoke all on public.products from anon, authenticated;
grant select on public.products to anon, authenticated;

drop policy if exists "Anyone can read active products" on public.products;
create policy "Anyone can read active products"
  on public.products for select
  to anon, authenticated
  using (is_active = true);

insert into public.products (id, name, description, category, price, currency, sort_order)
values
  ('avatar-standard', 'Аватар: Шлях води — звичайний квиток', 'Квиток на звичайне місце у залі.', 'Квитки', 240, 'UAH', 10),
  ('avatar-vip', 'Аватар: Шлях води — VIP-диван', 'Квиток на одне VIP-місце на дивані.', 'Квитки', 340, 'UAH', 11),
  ('batman-standard', 'Бетмен — звичайний квиток', 'Квиток на звичайне місце у залі.', 'Квитки', 200, 'UAH', 20),
  ('batman-vip', 'Бетмен — VIP-диван', 'Квиток на одне VIP-місце на дивані.', 'Квитки', 300, 'UAH', 21),
  ('dune-standard', 'Дюна: Частина друга — звичайний квиток', 'Квиток на звичайне місце у залі.', 'Квитки', 220, 'UAH', 30),
  ('dune-vip', 'Дюна: Частина друга — VIP-диван', 'Квиток на одне VIP-місце на дивані.', 'Квитки', 320, 'UAH', 31),
  ('grand-hotel-standard', 'Готель «Ґранд Будапешт» — звичайний квиток', 'Квиток на звичайне місце у залі.', 'Квитки', 170, 'UAH', 40),
  ('grand-hotel-vip', 'Готель «Ґранд Будапешт» — VIP-диван', 'Квиток на одне VIP-місце на дивані.', 'Квитки', 270, 'UAH', 41),
  ('inside-out-standard', 'Думками навиворіт 2 — звичайний квиток', 'Квиток на звичайне місце у залі.', 'Квитки', 180, 'UAH', 50),
  ('inside-out-vip', 'Думками навиворіт 2 — VIP-диван', 'Квиток на одне VIP-місце на дивані.', 'Квитки', 280, 'UAH', 51),
  ('interstellar-standard', 'Інтерстеллар — звичайний квиток', 'Квиток на звичайне місце у залі.', 'Квитки', 250, 'UAH', 60),
  ('interstellar-vip', 'Інтерстеллар — VIP-диван', 'Квиток на одне VIP-місце на дивані.', 'Квитки', 350, 'UAH', 61)
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  category = excluded.category,
  price = excluded.price,
  currency = excluded.currency,
  is_active = true,
  sort_order = excluded.sort_order,
  updated_at = now();

notify pgrst, 'reload schema';
commit;
