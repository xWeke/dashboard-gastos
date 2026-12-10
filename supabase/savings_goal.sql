-- Objetivo de ahorro (pestaña Ahorro). Una fila por usuario.
create table if not exists public.savings_goal (
  user_id      uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  amount       numeric not null check (amount > 0),
  name         text,
  target_month text,                      -- 'AAAA-MM' o null (sin fecha)
  updated_at   timestamptz not null default now()
);

alter table public.savings_goal enable row level security;

drop policy if exists "objetivo propio" on public.savings_goal;
create policy "objetivo propio" on public.savings_goal
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
