# Aplicación de viajes y radio · Unión de Mujeres Transportistas Bahía de Banderas

Proyecto Dªtªblɛ · código **mtbb** · Responsable de los datos: la Unión · Encargada: Dªtªblɛ.

Última actualización: 1-dic-2026.

---

## 1. Qué hacemos

Una sola aplicación web instalable (PWA: se instala desde una liga, sin tienda) con tres experiencias:

| Experiencia | Ruta | Acceso |
|---|---|---|
| Pasajero | `/pasajero` | Nombre + teléfono, sin contraseña. El teléfono lo recuerda. |
| Conductora | `/conductora` | Teléfono + PIN de 6 dígitos (lo asigna la administradora). |
| Central | `/central` | Correo + contraseña. Roles: administradora (todo) y operadora (sin altas ni tarifas). |
| Viaje compartido | `/v/<token>` | Pública; deja de funcionar al terminar el viaje. |

Bilingüe (español / inglés) con selector visible en todas las pantallas.

## 2. Qué ya tenemos (estado por hito)

### Hito 0 · Base ✅
- Proyecto de base de datos exclusivo **mtbb** (Supabase, ref `blxgtcjpfnictgskevnu`, región us-west-1, plan gratuito).
- Esquema completo de la sección 5.2 con **seguridad por filas (RLS)** en todas las tablas y **PostGIS** (cálculos de mapa).
- Acceso por rol funcionando (pasajero, conductora, central, administradora).
- App en línea en **https://app.mujerestransportistas.datable.com.mx** (2-dic-2026), certificado de seguridad Let's Encrypt válido hasta el 1-mar-2027 (se renueva solo).

### Hito 1 · Radio ✅ código y claves listas · ⏳ falta la prueba con 3 teléfonos reales
- Comprobado: la función `mtbb-radio-token` lee los 3 secretos, da pase a conductoras y central, y lo niega a pasajeros y a quien no tiene sesión. Los navegadores llegan al servidor de voz.
- No comprobado aún: el audio de punta a punta. El entorno de desarrollo no permite conexiones de voz (WebRTC), así que la prueba se hace en teléfonos (ver §7, «Prueba con 3 teléfonos»).
- Presiona y habla, recepción automática, canal general, privado una a una, difusión de la central.
- Turno de palabra (una persona a la vez), tono de «ocupado», prioridad de la central para interrumpir.
- Indicadores: quién habla (nombre y número económico), quién está conectada, estado de conexión.
- Reconexión automática; si se corta la señal de quien habla, el canal se libera solo en 4 s.
- Historial sin audio (`mtbb_radio_eventos`). Pantalla encendida con Wake Lock.

### Pedido de viaje navegable ✅ (adelanto del Hito 3)
- Origen (ubicación actual o mapa) y destino en mapa con las zonas dibujadas.
- Precio cerrado calculado en el servidor, con etiqueta **EJEMPLO**.
- Efectivo o tarjeta; ahora o reservado; código de abordaje de 4 dígitos; liga para compartir el viaje; botón 911 (Línea de atención a mujeres: PENDIENTE); cancelar; historial.
- La central ve las solicitudes. **La asignación automática y las ofertas a conductoras llegan en el Hito 3.**

### Panel de la central (parcial, adelanto del Hito 2)
- Radio con prioridad, mapa en vivo de conductoras en servicio, lista de viajes, alta/baja de socias y cambio de PIN, cambio de contraseña.

## 3. Hacia dónde vamos

| Hito | Contenido | Estado |
|---|---|---|
| 2 | Conductora + panel base completo (unidades con foto, edición de socias) | Parcial |
| 3 | Asignación automática a la más cercana, ofertas con tiempo límite, código para iniciar, llegada en mapa | Pendiente |
| 4 | Botón de auxilio con alerta a la central < 3 s, contactos de confianza | Pendiente |
| 5 | Reportes PDF/CSV con logo, documentos con vencimiento, calificaciones y quejas | Pendiente |
| 6 | Pruebas en dispositivos reales y guías visuales | Pendiente |

## 4. Decisiones tomadas

| Fecha | Decisión | Por qué |
|---|---|---|
| 1-dic-2026 | Base de datos en un proyecto **exclusivo** `mtbb`, no en `datable-sistema`. | `datable-sistema` es la producción de Dªtªblɛ y crea un perfil de Dªtªblɛ por cada usuario nuevo; aislar los datos de la Unión los protege y permite entregarlos completos. |
| 1-dic-2026 | `mtbb_viajes` (sitio actual) **no se toca**; los viajes de la app van en `mtbb_viajes_app`. | `mtbb_viajes` es la ubicación en vivo de `/tablet` y `/viaje`; mezclarla rompería esas páginas. |
| 1-dic-2026 | Conductoras: teléfono + PIN de 6 dígitos. | Aprobado por Alexa. Internamente cada conductora tiene una cuenta `conductora.<teléfono>@cuentas.mtbb.datable.com.mx` (no recibe correos). |
| 1-dic-2026 | Pasajero sin contraseña: el servidor crea una cuenta y guarda la llave en el teléfono. | Entrada sin fricción. Si borra los datos del navegador, se registra de nuevo. |
| 1-dic-2026 | El código de abordaje vive en una tabla aparte (`mtbb_viajes_codigos`) que solo el pasajero lee. | La conductora debe capturarlo; no debe poder leerlo. |
| 1-dic-2026 | Radio: LiveKit Cloud (plan gratuito) para desarrollo y demostración; servidor propio después. | Aprobado por Alexa. El cambio es solo de configuración (§7). |
| 1-dic-2026 | Turno de palabra: cada teléfono aplica las mismas reglas a los mismos mensajes; además solo se reproduce el audio de quien tiene la palabra. | Sin servidor extra. Reglas en `src/lib/turno.ts`, con pruebas. |
| 1-dic-2026 | Zonas EJEMPLO = círculos aproximados por localidad. | Para la demostración. El editor de polígonos llega en el Hito 3. |

## 5. Cómo instalar y correr

Requisitos: Node 20 o más reciente.

```bash
npm install
cp .env.example .env.local   # llenar con la URL y la llave pública del proyecto
npm run dev                  # http://localhost:5173
npm run check                # tipos + pruebas + compilación (antes de cada cambio)
```

Prueba de seguridad por filas contra la base real (crea dos pasajeros de prueba; bórralos después, ver §9):

```bash
node --env-file=.env.local pruebas/rls.mjs
```

Resultado del 1-dic-2026: **11 de 11 pruebas pasaron** (B no ve los viajes de A, ni su código, ni puede cancelarlos; nadie puede cambiarse el rol; sin sesión no se lee nada).

## 6. Despliegue

- Repositorio: `d4tabl3-creator/mtbb-app` (privado), rama `main` = producción.
- PENDIENTE (manual): enlazar el repositorio al proyecto para que cada cambio en `main` se publique solo: proyecto `mtbb-app` → **Settings** → **Git** → **Connect Git Repository** → GitHub → `mtbb-app`. Mientras tanto, cada publicación se dispara a mano.

- Proyecto de publicación: `mtbb-app` (equipo Datable). Compila con `npm run build`; sale en `dist/`.
- Variables públicas (van al navegador): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. Ya están cargadas en el proyecto.
- Dominio: `app.mujerestransportistas.datable.com.mx`.
- Las ligas técnicas del proveedor de alojamiento quedan protegidas con inicio de sesión; solo el dominio oficial es público.

### Registro DNS (Namecheap)
1. Entra a Namecheap → **Domain List** → en `datable.com.mx` toca **Manage**.
2. Pestaña **Advanced DNS** → **Add New Record**.
3. Tipo: **CNAME Record** · Host: `app.mujerestransportistas` · Value: `070235f7e267e99f.vercel-dns-017.com.` · TTL: Automatic.
4. Toca la palomita verde para guardar. Puede tardar de 5 a 30 minutos.

## 7. Radio: configuración y cambio a servidor propio

La app nunca guarda claves del radio. El navegador pide un pase a la función `mtbb-radio-token`, que valida el rol y el canal y firma el pase con estos **tres secretos** de las funciones del servidor (Supabase → Edge Functions → Secrets):

| Secreto | Ejemplo | Qué es |
|---|---|---|
| `LIVEKIT_URL` | `wss://<proyecto>.livekit.cloud` | Dirección del servidor de voz |
| `LIVEKIT_API_KEY` | `API…` | Llave del servidor de voz |
| `LIVEKIT_API_SECRET` | (secreto) | Clave secreta del servidor de voz |

**Para pasar a un servidor propio:** instalar LiveKit Server (código abierto) en un servidor, y cambiar los tres secretos por los del servidor nuevo (`wss://radio.mujerestransportistas.datable.com.mx`, por ejemplo). No hay que reprogramar ni volver a publicar la app.

Salas: `mtbb-general` (todas + central) y `mtbb-dm-{idMenor}-{idMayor}` (privado). Al tocar «Privado» se avisa a la otra persona por el general y su teléfono abre el privado solo.

**Consumo (por confirmar con el plan vigente de LiveKit):** el proveedor cobra minutos de conexión aunque nadie hable. 25 conductoras × 10 h × 30 días ≈ 450,000 minutos/mes. El plan gratuito sirve para la demostración y el piloto chico; para operar se propone el servidor propio.

### Prueba con 3 teléfonos
1. Teléfono A y B: abrir `https://app.mujerestransportistas.datable.com.mx/conductora` y entrar con Conductora EJEMPLO 1 y 2. Teléfono C (o computadora): `/central` con la cuenta de administradora.
2. En los tres: tocar **Activar radio** y aceptar el micrófono. Esperar el punto verde «Conectada» y ver 3 en «Conectadas».
3. A mantiene presionado y habla: B y C oyen en menos de 1 s y ven «Conductora EJEMPLO 1 · EJ-01».
4. Mientras A habla, B presiona: debe oír el tono corto y ver «Ocupado».
5. Mientras A habla, C (central) presiona: A queda cortada («Te interrumpió…») y todos oyen a la central.
6. En A, tocar **🔒 Privado** junto a Conductora EJEMPLO 2: en B se abre solo el canal privado. A habla por el privado: B oye; C (en el general) NO oye.
7. Poner A en modo avión 10 s y regresar: debe decir «Reconectando…» y volver a «Conectada».

**Limitación de la versión web:** el radio se escucha con la app abierta y la pantalla encendida. Con el teléfono bloqueado llega en la Fase 2 (app nativa).

## 8. Seguridad y privacidad

- RLS en todas las tablas. Las acciones sensibles (pedir viaje, cancelar, cambiar estado, reportar ubicación) son funciones del servidor que validan la regla.
- Los roles solo se asignan en la función `mtbb-cuentas` (servidor). La primera administradora se creó con una llave de un solo uso (tabla privada `mtbb_arranque`, ya vacía).
- Ubicación de la conductora: solo mientras está disponible u ocupada; al pasar a «fuera de servicio» se borra.
- Liga de viaje compartido: token aleatorio de 24 caracteres; deja de responder al terminar o cancelar el viaje.
- Ninguna clave secreta en el navegador ni en el repositorio.
- PIN de 6 dígitos: el proveedor de acceso limita los intentos por dirección de red. Si se necesita más, se agrega bloqueo tras N intentos (pendiente de decidir).
- **Aviso de privacidad: PENDIENTE** de aprobación por la Unión.
- Recomendado (manual): en Supabase → Authentication → Sign In / Providers, apagar «Allow new users to sign up». Las cuentas se crean solo desde el servidor.

## 9. Respaldos

Plan gratuito de Supabase: sin respaldos automáticos descargables. Procedimiento manual semanal:

```bash
# Requiere la cadena de conexión (Supabase → Project Settings → Database → Connection string)
pg_dump "<cadena de conexión>" --schema=public --no-owner -f respaldo-mtbb-$(date +%F).sql
```

Guardar el archivo en el Drive de Dªtªblɛ. El esquema completo también vive en `supabase/migrations/`.

**Aviso:** los proyectos del plan gratuito se pausan tras 7 días sin uso. Durante el piloto el uso diario lo evita; antes de operar con usuarias reales conviene el plan de pago.

## 10. Tarifas de ejemplo

Fórmula EJEMPLO (1-dic-2026): `60 + 22 $/km × distancia en línea recta × 1.35`, redondeado a $10; mínimo y viaje dentro de la misma zona: $120; +$150 si sale del aeropuerto. Muestras: Aeropuerto → Nuevo Vallarta $350, → Bucerías $560, → Sayulita $1,060, → Punta de Mita $1,070; Bucerías → Sayulita $560.

Referencias públicas consultadas (no hay tabla oficial vigente publicada; las cifras varían por fuente y año):
- visit-vallarta.com — tarifas de taxi del aeropuerto PVR (Nuevo Vallarta sur $490, norte $590, Punta de Mita $900; sin fecha clara).
- thetraveler.org — guía de transporte del aeropuerto 2026 (aeropuerto → centro de Puerto Vallarta ≈ $300–450).
- welcomepickups.com — aeropuerto → Sayulita ≈ $1,767–2,000 (traslado privado).

Las tarifas del aeropuerto son más altas que las del taxi local; la matriz se reemplaza cuando la Unión entregue las suyas.

## 11. Cuentas de demostración (todas marcadas EJEMPLO)

- Conductora EJEMPLO 1, 2 y 3 (unidades EJ-01, EJ-02, EJ-03; teléfonos `0000000001`–`0000000003`). Los PIN se entregaron a Alexa por separado. Darlas de baja en «Socias» cuando estén las conductoras reales.

## 12. Pendientes (PENDIENTE = lo da la Unión o Alexa)

- PENDIENTE: número de la línea de atención a mujeres (lo confirma Liz). El 311 132 52 25 del sitio es de la campaña «Alto al acoso» y NO se usa. Al tenerlo: actualizar `mtbb_config` clave `linea_mujeres` (texto entre comillas) y el texto de `src/paginas/ViajeCompartido.tsx`.
- PENDIENTE: lista de conductoras y unidades.
- PENDIENTE: claves de LiveKit (cargarlas como secretos, §7).
- PENDIENTE: texto del aviso de privacidad.
- PENDIENTE: si la Unión está constituida (acta y RFC), para la Fase 2.
- `mtbb_viajes` (sitio, proyecto datable-sistema): pasos 1 y 2 hechos el 2-dic-2026 (funciones con llave por viaje + `/tablet` y `/viaje` publicados usándolas). Paso 3 PENDIENTE: quitar el acceso directo (`supabase/sitio/0002_mtbb_viajes_cerrar.sql`) después de confirmar en una tableta real que el viaje en vivo funciona. Los SQL del sitio viven en `supabase/sitio/` y se aplican en datable-sistema, no en mtbb.

## 13. Estructura

```
src/lib/turno.ts          reglas del turno de palabra (con pruebas)
src/lib/radio.ts          motor del radio sobre LiveKit
src/componentes/Radio.tsx pantalla del radio
src/paginas/              Inicio, Pasajero, Conductora, Central, ViajeCompartido
supabase/migrations/      esquema versionado (0001, 0002, 0003)
supabase/functions/       mtbb-cuentas (altas y roles), mtbb-radio-token (pase del radio)
pruebas/rls.mjs           prueba de seguridad por filas
```
