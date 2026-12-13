-- Saldo: esquema. Cada usuario ve y edita solo sus propios datos.

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  category text not null,
  note text,
  spent_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists expenses_user_date on public.expenses(user_id, spent_on desc);

-- direction: 'debo' = lo que yo debo; 'me_deben' = lo que me deben
create table if not exists public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  direction text not null check (direction in ('debo','me_deben')),
  person text not null,
  amount numeric(14,2) not null check (amount > 0),
  note text,
  due_on date,
  settled boolean not null default false,
  settled_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists debts_user on public.debts(user_id, settled);

alter table public.expenses enable row level security;
alter table public.debts enable row level security;

create policy "mis gastos" on public.expenses for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "mis deudas" on public.debts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.expenses, public.debts from anon;
