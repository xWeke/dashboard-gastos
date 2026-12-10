-- Conexión con el banco (Enable Banking). Una fila por usuario.
-- Solo la lee y escribe la Edge Function «banco» con la service role: RLS activada y sin políticas,
-- así que desde el navegador no se puede leer ni el session_id ni las cuentas.
create table if not exists public.bank_links (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  session_id  text not null,
  accounts    jsonb not null default '[]'::jsonb,   -- [{ uid, iban, name }]
  valid_until timestamptz,                          -- hasta cuándo vale el permiso del banco
  aspsp       text,
  last_sync   date,
  created_at  timestamptz not null default now()
);

alter table public.bank_links enable row level security;

-- Saldo real de la cuenta (último leído del banco), para mostrarlo junto a «Te quedan»
alter table public.bank_links add column if not exists balance    numeric;
alter table public.bank_links add column if not exists balance_at timestamptz;
