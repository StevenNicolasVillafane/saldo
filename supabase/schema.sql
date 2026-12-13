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

-- Registro con usuario y contraseña sin confirmación por mail (la app usa un mail interno usuario@usuarios.saldo.app).
create or replace function public.register_user(p_username text, p_password text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_username text := lower(trim(p_username));
  v_email text;
  v_id uuid := gen_random_uuid();
begin
  if v_username !~ '^[a-z0-9._-]{3,24}$' then raise exception 'Usuario inválido' using errcode = '22023'; end if;
  if length(coalesce(p_password, '')) < 6 then raise exception 'Contraseña muy corta' using errcode = '22023'; end if;
  v_email := v_username || '@usuarios.saldo.app';
  if exists (select 1 from auth.users where email = v_email) then raise exception 'Usuario ya existe' using errcode = '23505'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
    email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', v_username), now(), now(), '', '', '', '', '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true, 'username', v_username),
    'email', now(), now(), now());
end; $$;
revoke all on function public.register_user(text, text) from public;
grant execute on function public.register_user(text, text) to anon, authenticated;
