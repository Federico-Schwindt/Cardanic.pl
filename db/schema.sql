-- Cardanic demo schema (Neon / Postgres 16+)
create extension if not exists citext;
create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email citext unique not null,
  password_hash text not null,
  name text not null,
  role text not null default 'customer' check (role in ('customer','admin','owner')),
  created_at timestamptz not null default now()
);

create table if not exists vehicles (
  id serial primary key,
  slug text unique not null,
  make text not null,
  model text not null,
  generation text not null default '',
  years text not null default '',
  drivetrain text not null default ''
);

create table if not exists products (
  id serial primary key,
  slug text unique not null,
  sku text not null,
  name text not null,
  category text not null check (category in ('driveshaft','center_support','component','service')),
  short text not null default '',
  description_md text not null default '',
  price_eur numeric(10,2) not null check (price_eur >= 0),
  price_from boolean not null default false,
  pieces smallint,
  tube_material text,
  tube_od_mm numeric(6,1),
  power_rating_hp int,
  torque_nm int,
  oe_numbers text[] not null default '{}',
  images jsonb not null default '[]',
  fitments text[] not null default '{}',
  configurable boolean not null default false,
  lead_time_days int not null default 10,
  featured boolean not null default false,
  active boolean not null default true,
  sort int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists products_oe_idx on products using gin (oe_numbers);

create table if not exists garage (
  id serial primary key,
  user_id uuid not null references users(id) on delete cascade,
  label text not null,
  vehicle_slug text,
  notes text,
  created_at timestamptz not null default now()
);

create sequence if not exists order_seq start 1;

create table if not exists orders (
  id serial primary key,
  number text unique not null,
  user_id uuid references users(id) on delete set null,
  email citext not null,
  status text not null default 'pending' check (status in ('pending','paid','engineering_review','in_production','balancing','shipped','delivered','cancelled')),
  items jsonb not null,
  subtotal numeric(10,2) not null,
  shipping numeric(10,2) not null,
  total numeric(10,2) not null,
  currency text not null default 'EUR',
  shipping_address jsonb not null,
  payment jsonb not null,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists orders_user_idx on orders(user_id);

create table if not exists order_events (
  id serial primary key,
  order_id int not null references orders(id) on delete cascade,
  status text not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists quotes (
  id serial primary key,
  name text not null,
  email citext not null,
  phone text,
  vehicle text,
  spec jsonb,
  message text not null,
  status text not null default 'new' check (status in ('new','replied','closed')),
  created_at timestamptz not null default now()
);

create table if not exists settings (
  key text primary key,
  value jsonb not null
);

create table if not exists login_attempts (
  ip text not null,
  window_start timestamptz not null,
  count int not null default 1,
  primary key (ip, window_start)
);
