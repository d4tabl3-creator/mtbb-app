-- Dªtªblɛ · Sitio de la Unión · proyecto datable-sistema (xqbaiqfkpbyyjhqtbune).
-- Paso 3 de 3: SOLO después de publicar /tablet y /viaje con las funciones y verificarlos en producción.
-- Quita el acceso directo a la tabla; todo pasa por mtbb_viaje_publicar / mtbb_viaje_ver.

drop policy if exists "mtbb actualizar viaje" on public.mtbb_viajes;
drop policy if exists "mtbb crear viaje" on public.mtbb_viajes;
drop policy if exists "mtbb ver viaje" on public.mtbb_viajes;
revoke all on public.mtbb_viajes from anon, authenticated;
-- RLS sigue activo y sin políticas: nadie de afuera lee ni escribe directo.

-- Para revertir (solo en emergencia), volver a crear las 3 políticas anteriores:
--   create policy "mtbb ver viaje" on public.mtbb_viajes for select to anon using (actualizado > now() - interval '6 hours');
--   create policy "mtbb crear viaje" on public.mtbb_viajes for insert to anon with check (true);
--   create policy "mtbb actualizar viaje" on public.mtbb_viajes for update to anon using (creado > now() - interval '6 hours') with check (true);
--   grant select, insert, update on public.mtbb_viajes to anon;
