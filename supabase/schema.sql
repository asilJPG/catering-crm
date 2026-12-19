-- AYYOM CRM: схема Postgres (перенос с Convex).
-- Правила:
--  * Клиент к таблицам напрямую не ходит: RLS включён, политик нет, права у anon/authenticated отняты.
--    Всё идёт через серверные функции (/api) с ключом service role и проверкой прав.
--  * `id` — строковый идентификатор приложения (как в Convex). У users это бывший `_id` Convex.
--  * `seq` — порядок вставки: Convex отдавал каталог в порядке создания, интерфейс на это рассчитывает.
--  * Вложенные массивы и объекты хранятся в jsonb в том же виде (camelCase внутри), что и в Convex.

create table if not exists catalog (
  seq         bigint generated always as identity,
  id          text primary key,
  kind        text not null check (kind in ('dish','furniture','equipment','service','product')),
  category    text not null,
  name        text not null,
  description text,
  image_path  text,                          -- путь в бакете Storage `catalog`; null — нет фото
  formats     text[] check (formats <@ array['banquet','buffet','coffee_break']),
  hidden      boolean not null default false, -- снято с лендинга вручную
  unit        text not null,
  price       double precision not null,
  stock       double precision,
  weight      double precision,
  tech_card   jsonb,
  cost_price  double precision
);
create index if not exists catalog_seq_idx on catalog (seq);

create table if not exists catalog_terms (
  seq   bigint generated always as identity primary key,
  type  text not null check (type in ('category','unit')),
  kind  text check (kind in ('dish','furniture','equipment','service','product')),
  name  text not null
);
create index if not exists catalog_terms_type_idx on catalog_terms (type);

create table if not exists kits (
  seq         bigint generated always as identity,
  id          text primary key,
  name        text not null,
  description text,
  image_path  text,
  items       jsonb not null default '[]'
);

create table if not exists clients (
  seq     bigint generated always as identity,
  id      text primary key,
  name    text not null,
  company text not null,
  phone   text not null,
  email   text not null
);

create table if not exists events (
  seq         bigint generated always as identity,
  id          text primary key,
  title       text not null,
  client_id   text not null,
  format      text not null check (format in ('banquet','buffet','coffee_break','wedding','corporate','bbq')),
  date        text not null,
  end_date    text,
  start_time  text not null,
  end_time    text not null,
  venue       text not null,
  guests      double precision not null,
  status      text not null check (status in ('draft','confirmed','in_progress','done','cancelled')),
  lines       jsonb not null default '[]',
  discount    double precision not null,
  service_fee double precision,
  prepaid     double precision not null,
  notes       text not null,
  responsible text,
  return_act  jsonb,
  created_by  text,
  kits        jsonb,
  order_id    text,
  created_at  text not null
);
create index if not exists events_created_by_idx on events (created_by);

create table if not exists orders (
  seq          bigint generated always as identity,
  id           text primary key,
  contact_name text not null,
  phone        text not null,
  source       text not null,
  format       text not null check (format in ('banquet','buffet','coffee_break','wedding','corporate','bbq')),
  date         text not null,
  guests       double precision not null,
  budget       double precision,
  comment      text not null,
  status       text not null check (status in ('new','in_work','converted','rejected')),
  event_id     text,
  created_at   text not null
);

create table if not exists tasks (
  seq        bigint generated always as identity,
  id         text primary key,
  title      text not null,
  done       boolean not null,
  due_date   text not null,
  assignee   text not null,
  event_id   text,
  created_by text not null,
  created_at text not null
);

create table if not exists notes (
  seq        bigint generated always as identity,
  id         text primary key,
  title      text not null,
  body       text not null,
  pinned     boolean not null,
  event_id   text,
  created_by text not null,
  created_at text not null,
  updated_at text not null
);

create table if not exists finance_categories (
  seq      bigint generated always as identity,
  id       text primary key,
  kind     text not null check (kind in ('income','expense')),
  name     text not null,
  system   text check (system in ('purchase','event-payment')),
  archived boolean not null
);

create table if not exists finance (
  seq          bigint generated always as identity,
  id           text primary key,
  number       text not null,
  kind         text not null check (kind in ('income','expense')),
  date         text not null,
  amount       double precision not null,
  category_id  text not null,
  event_id     text,
  counterparty text not null,
  method       text not null check (method in ('cash','card','transfer')),
  comment      text not null,
  source       text not null check (source in ('manual','stock')),
  stock_doc_id text,
  status       text not null check (status in ('posted','cancelled')),
  created_by   text,
  created_at   text not null
);
create index if not exists finance_event_idx on finance (event_id);

create table if not exists stock_docs (
  seq          bigint generated always as identity,
  id           text primary key,
  number       text not null,
  kind         text not null check (kind in ('receipt','writeoff')),
  date         text not null,
  lines        jsonb not null default '[]',
  counterparty text not null,
  reason       text not null,
  comment      text not null,
  event_id     text,
  finance_id   text,
  status       text not null check (status in ('posted','cancelled')),
  created_by   text,
  created_at   text not null
);

-- Счётчики номеров документов: П-, Р-, ПТ-, СП-.
create table if not exists counters (
  name  text primary key,
  value bigint not null
);

-- Вход только по паролю: pass_hash = HMAC-SHA256(PASSWORD_PEPPER, пароль), уникален.
create table if not exists users (
  seq         bigint generated always as identity,
  id          text primary key default gen_random_uuid()::text,
  name        text not null,
  role        text not null check (role in ('admin','director','manager')),
  active      boolean not null,
  pass_hash   text not null unique,
  permissions text[]
);

create table if not exists sessions (
  token      text primary key,
  user_id    text not null references users (id) on delete cascade,
  expires_at bigint not null
);
create index if not exists sessions_user_idx on sessions (user_id);

-- Неудачные попытки входа: ограничение перебора пароля.
create table if not exists login_attempts (
  seq       bigint generated always as identity primary key,
  device_id text not null,
  at        bigint not null
);
create index if not exists login_attempts_device_idx on login_attempts (device_id, at);
create index if not exists login_attempts_at_idx on login_attempts (at);

-- ── Закрываем всё для клиентских ролей ──
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

-- ── Фото блюд: публичный бакет (читать по ссылке может любой, писать — только сервер) ──
insert into storage.buckets (id, name, public)
values ('catalog', 'catalog', true)
on conflict (id) do update set public = true;

-- ── Права серверной роли ──
-- В новых проектах Supabase таблицы не получают права автоматически: сервер (ключ service role)
-- без явного GRANT видит «permission denied». Клиентским ролям (anon, authenticated) права не даём.
grant usage on schema public to service_role;
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;

-- ── Портфолио для лендинга («События, которые мы накрывали») ──
-- Фото лежат в том же публичном бакете `catalog` под префиксом `portfolio/`.
create table if not exists portfolio (
  seq        bigint generated always as identity,
  id         text primary key,
  category   text not null check (category in ('wedding','corporate','buffet','banquet','coffee_break','dishes')),
  title      text not null default '',
  image_path text not null,
  hidden     boolean not null default false,
  created_at text not null
);
alter table portfolio enable row level security;
revoke all on portfolio from anon, authenticated;
grant all on portfolio to service_role;

-- ── Персонал на выход и кто стоит на каком заказе (миграция 20261219_staff.sql) ──
create table if not exists staff (
  seq         bigint generated always as identity,
  id          text primary key,
  name        text not null,
  phone       text not null,
  telegram    text not null default '',
  position_id text,
  note        text not null default '',
  active      boolean not null default true,
  created_at  text not null
);

create table if not exists event_staff (
  seq         bigint generated always as identity,
  id          text primary key,
  event_id    text not null references events (id) on delete cascade,
  staff_id    text not null references staff (id),
  position_id text,
  status      text not null check (status in ('invited','going','declined')),
  updated_at  text not null,
  unique (event_id, staff_id)
);
create index if not exists event_staff_event_idx on event_staff (event_id);
create index if not exists event_staff_staff_idx on event_staff (staff_id);

alter table staff enable row level security;
alter table event_staff enable row level security;
revoke all on staff, event_staff from anon, authenticated;
grant all on staff, event_staff to service_role;
