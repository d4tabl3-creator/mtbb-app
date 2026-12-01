-- Dªtªblɛ · 0002: configuración inicial y zonas/tarifas de EJEMPLO.
-- Las zonas son círculos aproximados alrededor de cada localidad y las tarifas son una ESTIMACIÓN
-- (ver DOCUMENTACION.md → «Tarifas de ejemplo»). Se reemplazan cuando la Unión entregue las suyas.

insert into public.mtbb_config (clave, valor, descripcion) values
  ('oferta_segundos', '20', 'Tiempo para aceptar o rechazar una oferta de viaje'),
  ('ubicacion_segundos', '8', 'Cada cuántos segundos la conductora envía su ubicación (5–10)'),
  ('max_intentos', '5', 'Conductoras a las que se ofrece un viaje antes de pasarlo a la central'),
  ('ubicacion_vigente_segundos', '60', 'Antigüedad máxima de la ubicación para recibir ofertas'),
  ('linea_mujeres', '"311 132 52 25"', 'Línea de atención a mujeres (tomada del sitio actual; POR CONFIRMAR con la Unión)'),
  ('telefono_emergencias', '"911"', 'Número de emergencias')
on conflict (clave) do nothing;

-- Zonas EJEMPLO: centro aproximado (lat, lng) y radio en metros.
with centros (nombre, lat, lng, radio) as (values
  ('Aeropuerto PVR',            20.6801, -105.2544, 1200),
  ('Puerto Vallarta (centro)',  20.6100, -105.2330, 3000),
  ('Nuevo Vallarta',            20.6990, -105.2960, 2800),
  ('Mezcales',                  20.7330, -105.2800, 1500),
  ('San Vicente',               20.7640, -105.2600, 1500),
  ('Bucerías',                  20.7560, -105.3330, 2500),
  ('La Cruz de Huanacaxtle',    20.7470, -105.3800, 2000),
  ('Punta de Mita',             20.7700, -105.5170, 3000),
  ('Sayulita',                  20.8690, -105.4400, 2500)
)
insert into public.mtbb_zonas (nombre, poligono, es_ejemplo)
select nombre,
       extensions.st_asgeojson(
         extensions.st_buffer(extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography, radio, 16)::extensions.geometry
       )::jsonb,
       true
from centros
on conflict (nombre) do nothing;

-- Matriz EJEMPLO: 60 + 22 $/km × distancia en línea recta × 1.35 (factor de camino), redondeado a $10,
-- mínimo $120 (viaje dentro de la misma zona = $120) y +$150 si sale del aeropuerto.
insert into public.mtbb_tarifas (zona_origen, zona_destino, precio, vigente_desde, es_ejemplo, fuente)
select o.id, d.id,
       case when o.id = d.id then 120
            else greatest(120, round((60 + 22 * 1.35 * extensions.st_distance(
                   extensions.st_centroid(o.geom)::extensions.geography,
                   extensions.st_centroid(d.geom)::extensions.geography) / 1000) / 10) * 10)
       end + case when o.nombre = 'Aeropuerto PVR' and o.id <> d.id then 150 else 0 end,
       date '2026-12-01', true,
       'EJEMPLO · estimación Dªtªblɛ 1-dic-2026 con referencias públicas de tarifas de aeropuerto (ver DOCUMENTACION.md)'
from public.mtbb_zonas o cross join public.mtbb_zonas d
where o.es_ejemplo and d.es_ejemplo
on conflict do nothing;
