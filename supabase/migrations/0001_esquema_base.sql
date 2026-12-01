-- Dªtªblɛ · Unión de Mujeres Transportistas Bahía de Banderas
-- 0001: esquema base de la aplicación de viajes y radio.
-- Todas las tablas llevan prefijo mtbb_ y seguridad por filas (RLS).
-- Las acciones sensibles se hacen con funciones (RPC) que validan en el servidor.

create extension if not exists postgis with schema extensions;

-- ───────────────────────── Tablas ─────────────────────────

create table public.mtbb_perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  rol text not null check (rol in ('pasajero', 'conductora', 'central', 'admin')),
  nombre text not null check (char_length(nombre) between 1 and 80),
  telefono text check (telefono ~ '^[0-9]{10,13}$'),
  foto_url text,
  idioma text not null default 'es' check (idioma in ('es', 'en')),
  creado timestamptz not null default now()
);
comment on table public.mtbb_perfiles is 'Una fila por usuaria/usuario. El rol solo lo asigna el servidor (función mtbb-cuentas).';

create table public.mtbb_unidades (
  id uuid primary key default gen_random_uuid(),
  numero_economico text not null unique check (char_length(numero_economico) between 1 and 12),
  placas text,
  marca text,
  modelo text,
  color text,
  foto_url text,
  activa boolean not null default true,
  creado timestamptz not null default now()
);

create table public.mtbb_conductoras (
  perfil_id uuid primary key references public.mtbb_perfiles (id) on delete cascade,
  unidad_id uuid references public.mtbb_unidades (id) on delete set null,
  estado text not null default 'fuera' check (estado in ('disponible', 'ocupada', 'fuera')),
  medio_cobro_url text,
  activa boolean not null default true,
  actualizado timestamptz not null default now()
);

create table public.mtbb_documentos (
  id uuid primary key default gen_random_uuid(),
  conductora_id uuid not null references public.mtbb_conductoras (perfil_id) on delete cascade,
  tipo text not null,
  archivo_url text,
  vence date,
  creado timestamptz not null default now()
);

create table public.mtbb_ubicaciones (
  conductora_id uuid primary key references public.mtbb_conductoras (perfil_id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  rumbo real,
  actualizado timestamptz not null default now(),
  geo extensions.geography(point, 4326)
    generated always as (extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography) stored
);
create index mtbb_ubicaciones_geo on public.mtbb_ubicaciones using gist (geo);

create table public.mtbb_zonas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  poligono jsonb not null,               -- GeoJSON (Polygon o MultiPolygon)
  geom extensions.geometry(geometry, 4326),  -- se llena solo desde «poligono»
  activa boolean not null default true,
  es_ejemplo boolean not null default false,
  creado timestamptz not null default now()
);
create index mtbb_zonas_geom on public.mtbb_zonas using gist (geom);

create table public.mtbb_tarifas (
  id uuid primary key default gen_random_uuid(),
  zona_origen uuid not null references public.mtbb_zonas (id) on delete cascade,
  zona_destino uuid not null references public.mtbb_zonas (id) on delete cascade,
  precio numeric(10, 2) not null check (precio > 0),
  vigente_desde date not null default current_date,
  es_ejemplo boolean not null default false,
  fuente text,
  unique (zona_origen, zona_destino, vigente_desde)
);

create table public.mtbb_viajes_app (
  id uuid primary key default gen_random_uuid(),
  pasajero_id uuid not null references public.mtbb_perfiles (id),
  conductora_id uuid references public.mtbb_conductoras (perfil_id),
  origen_lat double precision not null,
  origen_lng double precision not null,
  origen_texto text,
  destino_lat double precision not null,
  destino_lng double precision not null,
  destino_texto text,
  zona_origen uuid references public.mtbb_zonas (id),
  zona_destino uuid references public.mtbb_zonas (id),
  precio numeric(10, 2) not null,
  precio_es_ejemplo boolean not null default false,
  estado text not null default 'solicitado'
    check (estado in ('solicitado', 'ofertado', 'asignado', 'en_camino', 'a_bordo', 'terminado', 'cancelado')),
  programado_para timestamptz,
  metodo_pago text not null default 'efectivo' check (metodo_pago in ('efectivo', 'tarjeta')),
  token_compartir text not null unique,
  creado timestamptz not null default now(),
  ofertado_en timestamptz,
  asignado_en timestamptz,
  en_camino_en timestamptz,
  a_bordo_en timestamptz,
  terminado_en timestamptz,
  cancelado_en timestamptz,
  cancelado_por uuid
);
create index mtbb_viajes_app_pasajero on public.mtbb_viajes_app (pasajero_id, creado desc);
create index mtbb_viajes_app_conductora on public.mtbb_viajes_app (conductora_id, creado desc);
create index mtbb_viajes_app_estado on public.mtbb_viajes_app (estado);

-- El código de abordaje vive aparte: solo el pasajero lo puede leer; la conductora lo captura.
create table public.mtbb_viajes_codigos (
  viaje_id uuid primary key references public.mtbb_viajes_app (id) on delete cascade,
  codigo text not null check (codigo ~ '^[0-9]{4}$')
);

create table public.mtbb_ubicaciones_viaje (
  id bigint generated always as identity primary key,
  viaje_id uuid not null references public.mtbb_viajes_app (id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  en timestamptz not null default now()
);
comment on table public.mtbb_ubicaciones_viaje is 'Historial de posiciones SOLO durante viajes en curso.';

create table public.mtbb_ofertas (
  id uuid primary key default gen_random_uuid(),
  viaje_id uuid not null references public.mtbb_viajes_app (id) on delete cascade,
  conductora_id uuid not null references public.mtbb_conductoras (perfil_id),
  enviada timestamptz not null default now(),
  expira timestamptz not null,
  respondida timestamptz,
  respuesta text check (respuesta in ('aceptada', 'rechazada', 'expirada'))
);
create index mtbb_ofertas_conductora on public.mtbb_ofertas (conductora_id, enviada desc);

create table public.mtbb_calificaciones (
  viaje_id uuid primary key references public.mtbb_viajes_app (id) on delete cascade,
  estrellas smallint not null check (estrellas between 1 and 5),
  comentario text check (char_length(comentario) <= 1000),
  es_queja boolean not null default false,
  creada timestamptz not null default now()
);

create table public.mtbb_alertas (
  id uuid primary key default gen_random_uuid(),
  viaje_id uuid references public.mtbb_viajes_app (id),
  usuario_id uuid not null references public.mtbb_perfiles (id),
  lat double precision,
  lng double precision,
  tipo text not null default 'auxilio',
  creada timestamptz not null default now(),
  atendida_por uuid references public.mtbb_perfiles (id),
  atendida timestamptz
);

create table public.mtbb_contactos_confianza (
  id uuid primary key default gen_random_uuid(),
  pasajero_id uuid not null references public.mtbb_perfiles (id) on delete cascade,
  nombre text not null,
  telefono text not null check (telefono ~ '^[0-9]{10,13}$')
);

create table public.mtbb_radio_eventos (
  id bigint generated always as identity primary key,
  canal text not null,
  usuario_id uuid not null references public.mtbb_perfiles (id),
  inicio timestamptz not null default now(),
  fin timestamptz
);
create index mtbb_radio_eventos_inicio on public.mtbb_radio_eventos (inicio desc);

create table public.mtbb_config (
  clave text primary key,
  valor jsonb not null,
  descripcion text
);

-- ───────────────────────── Funciones de apoyo ─────────────────────────

create or replace function public.mtbb_rol() returns text
language sql stable security definer set search_path = public as $$
  select rol from public.mtbb_perfiles where id = auth.uid()
$$;

create or replace function public.mtbb_es_central() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select rol in ('central', 'admin') from public.mtbb_perfiles where id = auth.uid()), false)
$$;

create or replace function public.mtbb_es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select rol = 'admin' from public.mtbb_perfiles where id = auth.uid()), false)
$$;

create or replace function public.mtbb_es_flotilla() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select rol in ('conductora', 'central', 'admin') from public.mtbb_perfiles where id = auth.uid()), false)
$$;

-- ¿La conductora X atiende ahora un viaje de la persona actual?
create or replace function public.mtbb_mi_conductora_activa(p_conductora uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.mtbb_viajes_app v
    where v.pasajero_id = auth.uid() and v.conductora_id = p_conductora
      and v.estado in ('asignado', 'en_camino', 'a_bordo', 'terminado')
      and v.creado > now() - interval '1 day'
  )
$$;

create or replace function public.mtbb_zona_geom_trigger() returns trigger
language plpgsql set search_path = public, extensions as $$
begin
  new.geom := extensions.st_setsrid(extensions.st_geomfromgeojson(new.poligono::text), 4326);
  return new;
end $$;
create trigger mtbb_zonas_geom before insert or update of poligono on public.mtbb_zonas
  for each row execute function public.mtbb_zona_geom_trigger();

-- ───────────────────────── RLS ─────────────────────────

alter table public.mtbb_perfiles enable row level security;
alter table public.mtbb_unidades enable row level security;
alter table public.mtbb_conductoras enable row level security;
alter table public.mtbb_documentos enable row level security;
alter table public.mtbb_ubicaciones enable row level security;
alter table public.mtbb_zonas enable row level security;
alter table public.mtbb_tarifas enable row level security;
alter table public.mtbb_viajes_app enable row level security;
alter table public.mtbb_ubicaciones_viaje enable row level security;
alter table public.mtbb_viajes_codigos enable row level security;
alter table public.mtbb_ofertas enable row level security;
alter table public.mtbb_calificaciones enable row level security;
alter table public.mtbb_alertas enable row level security;
alter table public.mtbb_contactos_confianza enable row level security;
alter table public.mtbb_radio_eventos enable row level security;
alter table public.mtbb_config enable row level security;

-- Nadie anónimo lee nada directo; todo pasa por sesión.
revoke all on all tables in schema public from anon;

-- Perfiles
create policy "perfil propio" on public.mtbb_perfiles for select to authenticated
  using (id = auth.uid());
create policy "central ve perfiles" on public.mtbb_perfiles for select to authenticated
  using (public.mtbb_es_central());
create policy "flotilla se ve entre sí" on public.mtbb_perfiles for select to authenticated
  using (rol in ('conductora', 'central', 'admin') and public.mtbb_es_flotilla());
create policy "pasajero ve a su conductora" on public.mtbb_perfiles for select to authenticated
  using (rol = 'conductora' and public.mtbb_mi_conductora_activa(id));
create policy "editar perfil propio" on public.mtbb_perfiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy "admin edita perfiles" on public.mtbb_perfiles for update to authenticated
  using (public.mtbb_es_admin()) with check (public.mtbb_es_admin());
-- Solo se pueden cambiar nombre, foto e idioma desde la app; el rol jamás.
revoke update on public.mtbb_perfiles from authenticated;
grant update (nombre, foto_url, idioma) on public.mtbb_perfiles to authenticated;

-- Unidades
create policy "flotilla ve unidades" on public.mtbb_unidades for select to authenticated
  using (public.mtbb_es_flotilla());
create policy "pasajero ve la unidad de su viaje" on public.mtbb_unidades for select to authenticated
  using (exists (select 1 from public.mtbb_conductoras c
                 where c.unidad_id = mtbb_unidades.id and public.mtbb_mi_conductora_activa(c.perfil_id)));
create policy "admin administra unidades" on public.mtbb_unidades for all to authenticated
  using (public.mtbb_es_admin()) with check (public.mtbb_es_admin());

-- Conductoras
create policy "flotilla ve conductoras" on public.mtbb_conductoras for select to authenticated
  using (public.mtbb_es_flotilla());
create policy "pasajero ve a su conductora" on public.mtbb_conductoras for select to authenticated
  using (public.mtbb_mi_conductora_activa(perfil_id));
create policy "admin administra conductoras" on public.mtbb_conductoras for all to authenticated
  using (public.mtbb_es_admin()) with check (public.mtbb_es_admin());
create policy "conductora edita su medio de cobro" on public.mtbb_conductoras for update to authenticated
  using (perfil_id = auth.uid()) with check (perfil_id = auth.uid());
revoke update on public.mtbb_conductoras from authenticated;
grant update (medio_cobro_url) on public.mtbb_conductoras to authenticated;
-- La admin edita todo con funciones; para la admin se otorga update completo vía RPC (Hito 2).

-- Documentos
create policy "conductora ve sus documentos" on public.mtbb_documentos for select to authenticated
  using (conductora_id = auth.uid());
create policy "central ve documentos" on public.mtbb_documentos for select to authenticated
  using (public.mtbb_es_central());
create policy "admin administra documentos" on public.mtbb_documentos for all to authenticated
  using (public.mtbb_es_admin()) with check (public.mtbb_es_admin());

-- Ubicaciones (se escriben solo con mtbb_reportar_ubicacion)
create policy "central ve ubicaciones" on public.mtbb_ubicaciones for select to authenticated
  using (public.mtbb_es_central());
create policy "conductora ve la suya" on public.mtbb_ubicaciones for select to authenticated
  using (conductora_id = auth.uid());
create policy "pasajero ve a su conductora" on public.mtbb_ubicaciones for select to authenticated
  using (public.mtbb_mi_conductora_activa(conductora_id));

-- Zonas y tarifas: lectura para quien tenga sesión; solo la admin las edita.
create policy "leer zonas" on public.mtbb_zonas for select to authenticated using (true);
create policy "admin zonas" on public.mtbb_zonas for all to authenticated
  using (public.mtbb_es_admin()) with check (public.mtbb_es_admin());
create policy "leer tarifas" on public.mtbb_tarifas for select to authenticated using (true);
create policy "admin tarifas" on public.mtbb_tarifas for all to authenticated
  using (public.mtbb_es_admin()) with check (public.mtbb_es_admin());

-- Viajes (se crean y cambian solo con funciones)
create policy "pasajero ve sus viajes" on public.mtbb_viajes_app for select to authenticated
  using (pasajero_id = auth.uid());
create policy "conductora ve sus viajes" on public.mtbb_viajes_app for select to authenticated
  using (conductora_id = auth.uid());
create policy "central ve viajes" on public.mtbb_viajes_app for select to authenticated
  using (public.mtbb_es_central());
create policy "pasajero ve su código" on public.mtbb_viajes_codigos for select to authenticated
  using (exists (select 1 from public.mtbb_viajes_app v where v.id = viaje_id and v.pasajero_id = auth.uid()));
revoke insert, update, delete on public.mtbb_viajes_app from authenticated;

create policy "central ve historial" on public.mtbb_ubicaciones_viaje for select to authenticated
  using (public.mtbb_es_central());
create policy "pasajero ve historial de su viaje" on public.mtbb_ubicaciones_viaje for select to authenticated
  using (exists (select 1 from public.mtbb_viajes_app v where v.id = viaje_id and v.pasajero_id = auth.uid()));

-- Ofertas
create policy "conductora ve sus ofertas" on public.mtbb_ofertas for select to authenticated
  using (conductora_id = auth.uid());
create policy "central ve ofertas" on public.mtbb_ofertas for select to authenticated
  using (public.mtbb_es_central());

-- Calificaciones
create policy "pasajero califica su viaje terminado" on public.mtbb_calificaciones for insert to authenticated
  with check (exists (select 1 from public.mtbb_viajes_app v
                      where v.id = viaje_id and v.pasajero_id = auth.uid() and v.estado = 'terminado'));
create policy "ver calificaciones propias" on public.mtbb_calificaciones for select to authenticated
  using (exists (select 1 from public.mtbb_viajes_app v
                 where v.id = viaje_id and (v.pasajero_id = auth.uid() or v.conductora_id = auth.uid())));
create policy "central ve calificaciones" on public.mtbb_calificaciones for select to authenticated
  using (public.mtbb_es_central());

-- Alertas
create policy "crear alerta propia" on public.mtbb_alertas for insert to authenticated
  with check (usuario_id = auth.uid() and atendida is null and atendida_por is null);
create policy "ver alertas propias" on public.mtbb_alertas for select to authenticated
  using (usuario_id = auth.uid());
create policy "central ve alertas" on public.mtbb_alertas for select to authenticated
  using (public.mtbb_es_central());
create policy "central atiende alertas" on public.mtbb_alertas for update to authenticated
  using (public.mtbb_es_central()) with check (public.mtbb_es_central());

-- Contactos de confianza
create policy "contactos propios" on public.mtbb_contactos_confianza for all to authenticated
  using (pasajero_id = auth.uid()) with check (pasajero_id = auth.uid());

-- Radio: historial (sin audio)
create policy "flotilla registra su turno" on public.mtbb_radio_eventos for insert to authenticated
  with check (usuario_id = auth.uid() and public.mtbb_es_flotilla());
create policy "cerrar turno propio" on public.mtbb_radio_eventos for update to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
create policy "ver turnos propios" on public.mtbb_radio_eventos for select to authenticated
  using (usuario_id = auth.uid());
create policy "central ve historial de radio" on public.mtbb_radio_eventos for select to authenticated
  using (public.mtbb_es_central());

-- Configuración
create policy "leer config" on public.mtbb_config for select to authenticated using (true);
create policy "admin config" on public.mtbb_config for all to authenticated
  using (public.mtbb_es_admin()) with check (public.mtbb_es_admin());

-- ───────────────────────── RPC ─────────────────────────

-- Zona que contiene un punto (la más pequeña si se enciman).
create or replace function public.mtbb_zona_de(p_lat double precision, p_lng double precision) returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select z.id from public.mtbb_zonas z
  where z.activa and extensions.st_contains(z.geom, extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326))
  order by extensions.st_area(z.geom) asc
  limit 1
$$;

-- Precio cerrado. Lo calcula SIEMPRE el servidor.
create or replace function public.mtbb_cotizar(
  p_origen_lat double precision, p_origen_lng double precision,
  p_destino_lat double precision, p_destino_lng double precision)
returns table (zona_origen uuid, zona_origen_nombre text, zona_destino uuid, zona_destino_nombre text,
               precio numeric, es_ejemplo boolean)
language plpgsql stable security definer set search_path = public as $$
declare zo uuid; zd uuid;
begin
  if auth.uid() is null then raise exception 'sin sesión'; end if;
  zo := public.mtbb_zona_de(p_origen_lat, p_origen_lng);
  zd := public.mtbb_zona_de(p_destino_lat, p_destino_lng);
  return query
    select zo, (select nombre from public.mtbb_zonas where id = zo),
           zd, (select nombre from public.mtbb_zonas where id = zd),
           t.precio, t.es_ejemplo
    from (select null) x
    left join lateral (
      select t.precio, t.es_ejemplo from public.mtbb_tarifas t
      where t.zona_origen = zo and t.zona_destino = zd and t.vigente_desde <= current_date
      order by t.vigente_desde desc limit 1) t on true;
end $$;

-- Pedir viaje: recalcula el precio, genera código de abordaje y liga para compartir.
create or replace function public.mtbb_pedir_viaje(
  p_origen_lat double precision, p_origen_lng double precision, p_origen_texto text,
  p_destino_lat double precision, p_destino_lng double precision, p_destino_texto text,
  p_metodo_pago text default 'efectivo', p_programado_para timestamptz default null)
returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare c record; nuevo uuid;
begin
  if public.mtbb_rol() is distinct from 'pasajero' then raise exception 'solo pasajeros'; end if;
  if p_programado_para is not null and p_programado_para < now() then raise exception 'fecha pasada'; end if;
  if exists (select 1 from public.mtbb_viajes_app where pasajero_id = auth.uid()
             and estado in ('solicitado', 'ofertado', 'asignado', 'en_camino', 'a_bordo')
             and programado_para is null and p_programado_para is null) then
    raise exception 'ya tienes un viaje activo';
  end if;
  select * into c from public.mtbb_cotizar(p_origen_lat, p_origen_lng, p_destino_lat, p_destino_lng);
  if c.precio is null then raise exception 'fuera de zona'; end if;
  insert into public.mtbb_viajes_app (pasajero_id, origen_lat, origen_lng, origen_texto, destino_lat, destino_lng,
    destino_texto, zona_origen, zona_destino, precio, precio_es_ejemplo, programado_para,
    metodo_pago, token_compartir)
  values (auth.uid(), p_origen_lat, p_origen_lng, left(p_origen_texto, 200), p_destino_lat, p_destino_lng,
    left(p_destino_texto, 200), c.zona_origen, c.zona_destino, c.precio, c.es_ejemplo, p_programado_para,
    case when p_metodo_pago = 'tarjeta' then 'tarjeta' else 'efectivo' end,
    encode(extensions.gen_random_bytes(12), 'hex'))
  returning id into nuevo;
  insert into public.mtbb_viajes_codigos (viaje_id, codigo)
  values (nuevo, lpad((floor(random() * 10000))::int::text, 4, '0'));
  return nuevo;
end $$;

-- El pasajero consulta su código de abordaje (la conductora no puede).
create or replace function public.mtbb_mi_codigo(p_viaje uuid) returns text
language sql stable security definer set search_path = public as $$
  select k.codigo from public.mtbb_viajes_codigos k
  join public.mtbb_viajes_app v on v.id = k.viaje_id
  where k.viaje_id = p_viaje and v.pasajero_id = auth.uid()
$$;

create or replace function public.mtbb_cancelar_viaje(p_viaje uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  update public.mtbb_viajes_app set estado = 'cancelado', cancelado_en = now(), cancelado_por = auth.uid()
  where id = p_viaje
    and (pasajero_id = auth.uid() or public.mtbb_es_central())
    and estado in ('solicitado', 'ofertado', 'asignado', 'en_camino');
  if not found then raise exception 'no se puede cancelar'; end if;
end $$;

-- Estado de la conductora con un toque.
create or replace function public.mtbb_cambiar_estado(p_estado text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if p_estado not in ('disponible', 'ocupada', 'fuera') then raise exception 'estado inválido'; end if;
  update public.mtbb_conductoras set estado = p_estado, actualizado = now()
  where perfil_id = auth.uid() and activa;
  if not found then raise exception 'no eres conductora activa'; end if;
  if p_estado = 'fuera' then
    delete from public.mtbb_ubicaciones where conductora_id = auth.uid();  -- privacidad: fuera de servicio no se guarda
  end if;
end $$;

-- Ubicación en vivo: solo mientras está disponible u ocupada.
create or replace function public.mtbb_reportar_ubicacion(p_lat double precision, p_lng double precision, p_rumbo real default null)
returns void
language plpgsql volatile security definer set search_path = public as $$
declare v uuid;
begin
  if not exists (select 1 from public.mtbb_conductoras where perfil_id = auth.uid() and activa and estado <> 'fuera') then
    raise exception 'fuera de servicio';
  end if;
  insert into public.mtbb_ubicaciones (conductora_id, lat, lng, rumbo, actualizado)
  values (auth.uid(), p_lat, p_lng, p_rumbo, now())
  on conflict (conductora_id) do update set lat = excluded.lat, lng = excluded.lng, rumbo = excluded.rumbo, actualizado = now();
  select id into v from public.mtbb_viajes_app
   where conductora_id = auth.uid() and estado in ('en_camino', 'a_bordo') order by creado desc limit 1;
  if v is not null then
    insert into public.mtbb_ubicaciones_viaje (viaje_id, lat, lng) values (v, p_lat, p_lng);
  end if;
end $$;

-- Viaje compartido: datos mínimos por token; la liga deja de funcionar al terminar el viaje.
create or replace function public.mtbb_viaje_compartido(p_token text)
returns table (estado text, conductora text, numero_economico text, placas text, lat double precision,
               lng double precision, actualizado timestamptz, destino_texto text)
language sql stable security definer set search_path = public as $$
  select v.estado, p.nombre, u.numero_economico, u.placas, ub.lat, ub.lng, ub.actualizado, v.destino_texto
  from public.mtbb_viajes_app v
  left join public.mtbb_perfiles p on p.id = v.conductora_id
  left join public.mtbb_conductoras c on c.perfil_id = v.conductora_id
  left join public.mtbb_unidades u on u.id = c.unidad_id
  left join public.mtbb_ubicaciones ub on ub.conductora_id = v.conductora_id
  where v.token_compartir = p_token and v.estado not in ('terminado', 'cancelado')
$$;

-- Permisos de ejecución: nada para anónimos salvo la liga compartida.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.mtbb_rol(), public.mtbb_es_central(), public.mtbb_es_admin(),
  public.mtbb_es_flotilla(), public.mtbb_mi_conductora_activa(uuid),
  public.mtbb_zona_de(double precision, double precision),
  public.mtbb_cotizar(double precision, double precision, double precision, double precision),
  public.mtbb_pedir_viaje(double precision, double precision, text, double precision, double precision, text, text, timestamptz),
  public.mtbb_mi_codigo(uuid), public.mtbb_cancelar_viaje(uuid), public.mtbb_cambiar_estado(text),
  public.mtbb_reportar_ubicacion(double precision, double precision, real)
  to authenticated;
grant execute on function public.mtbb_viaje_compartido(text) to anon, authenticated;

-- Tiempo real
alter publication supabase_realtime add table public.mtbb_viajes_app, public.mtbb_ofertas,
  public.mtbb_ubicaciones, public.mtbb_alertas, public.mtbb_conductoras;
