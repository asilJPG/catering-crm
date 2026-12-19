// Таблицы раздела «Персонал»: люди, которые выходят на мероприятия (официанты, повара, бармены),
// и кто из них стоит на каком заказе. Только добавляет таблицы, существующие не трогает.
// Тот же текст лежит в supabase/migrations/20261219_staff.sql.
export const STAFF_SQL = `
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
`;
