-- Dªtªblɛ · Sitio de la Unión (/tablet y /viaje) · tabla mtbb_viajes en el proyecto datable-sistema.
-- OJO: este archivo NO es del proyecto mtbb; se aplica en datable-sistema (xqbaiqfkpbyyjhqtbune).
-- Paso 1 de 3 (solo agrega; no quita nada): llave por viaje + dos funciones.
--   mtbb_viaje_publicar: la tableta sube su ubicación; solo quien tiene la llave del viaje puede cambiarlo.
--   mtbb_viaje_ver:      /viaje lee un solo viaje por su id (el id va en la liga/QR).

alter table public.mtbb_viajes add column if not exists llave_hash text;
comment on column public.mtbb_viajes.llave_hash is 'SHA-256 de la llave que genera la tableta. Sin ella no se puede cambiar el viaje.';

create or replace function public.mtbb_viaje_publicar(
  p_id text, p_llave text, p_conductora text,
  p_lat double precision, p_lon double precision, p_precision real default null, p_activo boolean default true)
returns boolean
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  h text;
  fila record;
begin
  if p_id is null or p_id !~ '^[a-z0-9]{10,40}$' then raise exception 'id inválido'; end if;
  if p_llave is null or length(p_llave) < 16 or length(p_llave) > 128 then raise exception 'llave inválida'; end if;
  if p_lat is null or p_lon is null or p_lat not between -90 and 90 or p_lon not between -180 and 180 then
    raise exception 'coordenadas inválidas';
  end if;
  h := encode(extensions.digest(p_llave, 'sha256'), 'hex');

  select llave_hash, creado into fila from public.mtbb_viajes where id = p_id for update;
  if not found then
    insert into public.mtbb_viajes (id, conductora, lat, lon, precision_m, activo, actualizado, llave_hash)
    values (p_id, left(coalesce(p_conductora, ''), 40), p_lat, p_lon, p_precision, coalesce(p_activo, true), now(), h);
    return true;
  end if;

  -- Viajes creados antes de este cambio no tienen llave: la primera tableta que la mande se queda con el viaje.
  if fila.llave_hash is not null and fila.llave_hash <> h then raise exception 'no autorizado'; end if;
  -- Igual que la regla anterior: un viaje solo se actualiza durante sus primeras 6 horas.
  if fila.creado < now() - interval '6 hours' then raise exception 'viaje vencido'; end if;

  update public.mtbb_viajes
     set conductora = left(coalesce(p_conductora, ''), 40), lat = p_lat, lon = p_lon, precision_m = p_precision,
         activo = coalesce(p_activo, true), actualizado = now(), llave_hash = coalesce(llave_hash, h)
   where id = p_id;
  return true;
end $$;

create or replace function public.mtbb_viaje_ver(p_id text)
returns table (conductora text, lat double precision, lon double precision, actualizado timestamptz)
language sql stable security definer set search_path = public as $$
  select v.conductora, v.lat, v.lon, v.actualizado
  from public.mtbb_viajes v
  where v.id = p_id and v.actualizado > now() - interval '6 hours'
$$;

revoke execute on function public.mtbb_viaje_publicar(text, text, text, double precision, double precision, real, boolean) from public;
revoke execute on function public.mtbb_viaje_ver(text) from public;
grant execute on function public.mtbb_viaje_publicar(text, text, text, double precision, double precision, real, boolean) to anon, authenticated;
grant execute on function public.mtbb_viaje_ver(text) to anon, authenticated;
