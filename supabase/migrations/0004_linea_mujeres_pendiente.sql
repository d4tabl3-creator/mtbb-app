-- Dªtªblɛ · 0004: la línea de atención a mujeres queda PENDIENTE hasta que la Unión confirme el número.
-- (El 311 132 52 25 del sitio es de la campaña «Alto al acoso»; no está confirmado como línea de atención.)
update public.mtbb_config
set valor = 'null'::jsonb,
    descripcion = 'Línea de atención a mujeres: PENDIENTE de confirmar por la Unión. Mientras sea null, la app muestra «PENDIENTE».'
where clave = 'linea_mujeres';
