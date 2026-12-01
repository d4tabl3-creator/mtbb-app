-- Dªtªblɛ · 0003: llave de un solo uso para crear la primera administradora.
-- Tabla privada: RLS activo y sin políticas → solo el servidor (service_role) la lee.
create table public.mtbb_arranque (
  llave text primary key,
  creada timestamptz not null default now()
);
alter table public.mtbb_arranque enable row level security;
revoke all on public.mtbb_arranque from anon, authenticated;
comment on table public.mtbb_arranque is 'Privada. Llave temporal para la acción admin_inicial de mtbb-cuentas; se borra al usarse.';
