create table public.orders (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id),
  type text not null check (type in ('buy','sell')),
  date date not null,
  name text not null,
  usdt numeric not null,
  price numeric not null,
  amount numeric not null,
  "orderId" text,
  utr text,
  status text not null default 'Completed',
  receipt text,
  shot text
);
alter table public.orders enable row level security;
create policy "own orders" on public.orders for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.orders to authenticated;

