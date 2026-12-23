-- Run this once in your Supabase project's SQL Editor.
-- The browser app uses the anon key; row-level security scopes every order
-- to the authenticated user. Never use a service-role key in the frontend.

create table if not exists public.boutique_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  order_id text not null check (char_length(order_id) between 1 and 64),
  order_date date not null,
  customer_name text not null check (char_length(customer_name) between 1 and 120),
  phone text check (char_length(phone) <= 40),
  township_address text check (char_length(township_address) <= 255),
  item_name text not null check (char_length(item_name) between 1 and 160),
  category text not null check (category in ('Bag', 'Cosmetics')),
  qty integer not null check (qty between 1 and 4294967295),
  unit_price_mmk bigint not null check (unit_price_mmk between 0 and 9007199254740991),
  total_amount_mmk numeric generated always as (qty::numeric * unit_price_mmk::numeric) stored,
  payment_type text not null check (payment_type in ('Prepaid', 'COD')),
  payment_status text not null check (payment_status in ('Paid', 'Unpaid', 'Refunded')),
  delivery_status text not null check (delivery_status in ('Pending', 'Shipped', 'Delivered', 'Cancelled')),
  notes text check (char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint boutique_orders_total_safe check (total_amount_mmk <= 9007199254740991),
  constraint boutique_orders_user_order_id_unique unique (user_id, order_id)
);

create index if not exists boutique_orders_user_date_idx
  on public.boutique_orders (user_id, order_date desc, created_at desc);

alter table public.boutique_orders enable row level security;

drop policy if exists "Shop owners read their own orders" on public.boutique_orders;
create policy "Shop owners read their own orders"
  on public.boutique_orders for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Shop owners create their own orders" on public.boutique_orders;
create policy "Shop owners create their own orders"
  on public.boutique_orders for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Shop owners update their own orders" on public.boutique_orders;
create policy "Shop owners update their own orders"
  on public.boutique_orders for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Shop owners delete their own orders" on public.boutique_orders;
create policy "Shop owners delete their own orders"
  on public.boutique_orders for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.boutique_orders to authenticated;
