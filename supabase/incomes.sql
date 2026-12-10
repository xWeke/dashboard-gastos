-- Ingresos que suman a lo disponible del mes (Bizum que te hacen, devoluciones, ventas…).
-- «Te quedan» = presupuesto + ingresos del mes − gastado − ahorrado del mes.
create table if not exists public.incomes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade default auth.uid(),
  amount      numeric not null check (amount > 0),
  date        date not null,
  description text not null default '',
  note        text not null default '',
  created_at  timestamptz not null default now()
);

create index if not exists incomes_user_date on public.incomes (user_id, date);

alter table public.incomes enable row level security;

drop policy if exists "ingresos propios" on public.incomes;
create policy "ingresos propios" on public.incomes
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
