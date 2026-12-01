import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Cargando, Encabezado } from "../componentes/Encabezado";
import { Mapa, type Marca, type ZonaMapa } from "../componentes/Mapa";
import { useT } from "../lib/idioma";
import { useSesion } from "../lib/sesion";
import { sb } from "../lib/supabase";
import { normalizaTelefono } from "../lib/telefono";
import { dinero, fechaHora } from "../lib/formato";

export function Pasajero() {
  const { perfil, cargando, reentrarPasajero } = useSesion();
  const [intentado, setIntentado] = useState(false);
  useEffect(() => {
    if (!cargando && !perfil && !intentado) void reentrarPasajero().finally(() => setIntentado(true));
  }, [cargando, perfil, intentado, reentrarPasajero]);
  if (cargando || (!perfil && !intentado)) return <div className="pagina"><Encabezado /><Cargando /></div>;
  if (!perfil) return <EntrarPasajero />;
  if (perfil.rol !== "pasajero") return <Link to="/">…</Link>;
  return <PanelPasajero />;
}

function EntrarPasajero() {
  const t = useT();
  const { entrarPasajero } = useSesion();
  const [nombre, setNombre] = useState("");
  const [tel, setTel] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!normalizaTelefono(tel)) { setError(t("Escribe tu teléfono a 10 dígitos.", "Enter your 10-digit phone.")); return; }
    setEnviando(true);
    try { await entrarPasajero(nombre, tel); }
    catch { setError(t("No pudimos registrarte. Intenta de nuevo.", "We couldn't sign you up. Try again.")); }
    finally { setEnviando(false); }
  };
  return (
    <div className="pagina"><Encabezado subtitulo={t("Pedir un viaje", "Request a ride")} />
      <main className="contenido">
        <h1>{t("¿A dónde vamos?", "Where to?")}</h1>
        <p className="nota">{t("Solo tu nombre y teléfono. Sin contraseña: este teléfono te recordará.", "Just your name and phone. No password: this phone will remember you.")}</p>
        <form className="botones" onSubmit={enviar}>
          <label>{t("Tu nombre", "Your name")}
            <input autoComplete="given-name" value={nombre} onChange={(e) => setNombre(e.target.value)} required minLength={2} maxLength={80} />
          </label>
          <label>{t("Tu teléfono", "Your phone")}
            <input inputMode="tel" autoComplete="tel" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="322 123 4567" required />
          </label>
          {error && <div className="error" role="alert">{error}</div>}
          <button className="boton grande primario" disabled={enviando}>{enviando ? "…" : t("Continuar", "Continue")}</button>
        </form>
        <p className="nota">{t("Aviso de privacidad: PENDIENTE de aprobación por la Unión.", "Privacy notice: PENDING approval by the Union.")}</p>
      </main>
    </div>
  );
}

interface Punto { lat: number; lng: number; texto: string }
interface Cotizacion { zona_origen_nombre: string | null; zona_destino_nombre: string | null; precio: number | null; es_ejemplo: boolean }
interface Viaje {
  id: string; estado: string; precio: number; precio_es_ejemplo: boolean; origen_texto: string | null; destino_texto: string | null;
  origen_lat: number; origen_lng: number; destino_lat: number; destino_lng: number;
  programado_para: string | null; metodo_pago: string; token_compartir: string; creado: string; conductora_id: string | null;
}
const COLUMNAS = "id, estado, precio, precio_es_ejemplo, origen_texto, destino_texto, origen_lat, origen_lng, destino_lat, destino_lng, programado_para, metodo_pago, token_compartir, creado, conductora_id";
const ACTIVOS = ["solicitado", "ofertado", "asignado", "en_camino", "a_bordo"];

function PanelPasajero() {
  const t = useT();
  const { perfil } = useSesion();
  const [viajes, setViajes] = useState<Viaje[]>([]);
  const [vista, setVista] = useState<"pedir" | "historial">("pedir");

  const cargar = useCallback(async () => {
    const { data } = await sb.from("mtbb_viajes_app").select(COLUMNAS).order("creado", { ascending: false }).limit(30);
    setViajes((data as Viaje[]) ?? []);
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => {
    const c = sb.channel("mis-viajes")
      .on("postgres_changes", { event: "*", schema: "public", table: "mtbb_viajes_app", filter: `pasajero_id=eq.${perfil!.id}` }, () => void cargar())
      .subscribe();
    return () => { void sb.removeChannel(c); };
  }, [cargar, perfil]);

  const activo = viajes.find((v) => ACTIVOS.includes(v.estado) && !v.programado_para);

  return (
    <div className="pagina"><Encabezado subtitulo={t(`Hola, ${perfil!.nombre}`, `Hi, ${perfil!.nombre}`)} salir />
      <main className="contenido">
        {activo ? <ViajeActivo viaje={activo} alCambiar={cargar} /> : (
          <>
            <div className="pestanas">
              <button className={vista === "pedir" ? "activo" : ""} onClick={() => setVista("pedir")}>{t("Pedir viaje", "Request ride")}</button>
              <button className={vista === "historial" ? "activo" : ""} onClick={() => setVista("historial")}>{t("Mis viajes", "My rides")}</button>
            </div>
            {vista === "pedir" ? <Pedir alPedir={cargar} /> : <Historial viajes={viajes} />}
          </>
        )}
      </main>
    </div>
  );
}

function Pedir({ alPedir }: { alPedir: () => void }) {
  const t = useT();
  const [zonas, setZonas] = useState<ZonaMapa[]>([]);
  const [origen, setOrigen] = useState<Punto | null>(null);
  const [destino, setDestino] = useState<Punto | null>(null);
  const [eligiendo, setEligiendo] = useState<"origen" | "destino">("origen");
  const [cot, setCot] = useState<Cotizacion | null>(null);
  const [pago, setPago] = useState<"efectivo" | "tarjeta">("efectivo");
  const [cuando, setCuando] = useState<"ahora" | "reservar">("ahora");
  const [fecha, setFecha] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [centro, setCentro] = useState<[number, number] | null>(null);

  useEffect(() => {
    void sb.from("mtbb_zonas").select("id, nombre, poligono").eq("activa", true)
      .then(({ data }) => setZonas((data as ZonaMapa[]) ?? []));
  }, []);

  useEffect(() => {
    setCot(null);
    if (!origen || !destino) return;
    void sb.rpc("mtbb_cotizar", { p_origen_lat: origen.lat, p_origen_lng: origen.lng, p_destino_lat: destino.lat, p_destino_lng: destino.lng })
      .then(({ data, error: e }) => {
        if (e) { setError(t("No se pudo calcular el precio.", "Could not calculate the price.")); return; }
        setCot(((data as Cotizacion[]) ?? [])[0] ?? null);
      });
  }, [origen, destino, t]);

  const miUbicacion = () => {
    setError("");
    if (!("geolocation" in navigator)) { setError(t("Tu teléfono no comparte ubicación.", "Your phone can't share location.")); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setOrigen({ lat: p.coords.latitude, lng: p.coords.longitude, texto: t("Mi ubicación", "My location") });
        setCentro([p.coords.latitude, p.coords.longitude]);
        setEligiendo("destino");
      },
      () => setError(t("Activa el permiso de ubicación o toca el mapa.", "Allow location or tap the map.")),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const tocar = (lat: number, lng: number) => {
    const punto = { lat, lng, texto: "" };
    if (eligiendo === "origen") { setOrigen(punto); setEligiendo("destino"); }
    else setDestino(punto);
  };

  const marcas = useMemo<Marca[]>(() => [
    ...(origen ? [{ id: "o", lat: origen.lat, lng: origen.lng, tipo: "origen" as const, texto: t("Origen", "Pickup") }] : []),
    ...(destino ? [{ id: "d", lat: destino.lat, lng: destino.lng, tipo: "destino" as const, texto: t("Destino", "Drop-off") }] : []),
  ], [origen, destino, t]);

  const confirmar = async () => {
    if (!origen || !destino || !cot?.precio) return;
    setError("");
    let programado: string | null = null;
    if (cuando === "reservar") {
      const f = new Date(fecha);
      if (!fecha || isNaN(f.getTime()) || f.getTime() < Date.now() + 15 * 60_000) {
        setError(t("Elige una fecha y hora con al menos 15 minutos de anticipación.", "Pick a time at least 15 minutes ahead."));
        return;
      }
      programado = f.toISOString();
    }
    setEnviando(true);
    const { error: e } = await sb.rpc("mtbb_pedir_viaje", {
      p_origen_lat: origen.lat, p_origen_lng: origen.lng, p_origen_texto: origen.texto || cot.zona_origen_nombre,
      p_destino_lat: destino.lat, p_destino_lng: destino.lng, p_destino_texto: destino.texto || cot.zona_destino_nombre,
      p_metodo_pago: pago, p_programado_para: programado,
    });
    setEnviando(false);
    if (e) {
      setError(/activo/.test(e.message) ? t("Ya tienes un viaje en curso.", "You already have an active ride.")
        : /zona/.test(e.message) ? t("Ese punto está fuera de las zonas de servicio.", "That point is outside the service zones.")
        : t("No se pudo pedir el viaje.", "Could not request the ride."));
      return;
    }
    setOrigen(null); setDestino(null); setEligiendo("origen");
    alPedir();
  };

  return (
    <>
      <div className="dos">
        <button className={`boton ${eligiendo === "origen" ? "primario" : ""}`} onClick={() => setEligiendo("origen")}>
          🟢 {origen ? (origen.texto || t("Origen ✓", "Pickup ✓")) : t("Origen", "Pickup")}
        </button>
        <button className={`boton ${eligiendo === "destino" ? "primario" : ""}`} onClick={() => setEligiendo("destino")}>
          🔴 {destino ? t("Destino ✓", "Drop-off ✓") : t("Destino", "Drop-off")}
        </button>
      </div>
      <p className="nota">
        {eligiendo === "origen" ? t("Toca el mapa donde te recogemos, o usa tu ubicación.", "Tap the map for pickup, or use your location.")
          : t("Toca el mapa en tu destino.", "Tap the map at your destination.")}
      </p>
      {eligiendo === "origen" && <button className="boton" onClick={miUbicacion}>📍 {t("Usar mi ubicación", "Use my location")}</button>}
      <Mapa zonas={zonas} marcas={marcas} alTocar={tocar} centro={centro} alto={340} />

      {origen && destino && (
        <div className="tarjeta">
          {cot === null ? <p>{t("Calculando precio…", "Calculating price…")}</p> : cot.precio == null ? (
            <p>{t("Uno de los puntos está fuera de las zonas de servicio (áreas rosas).", "One point is outside the service zones (pink areas).")}</p>
          ) : (
            <>
              <div className="fila">
                <div>
                  <div className="nota">{cot.zona_origen_nombre} → {cot.zona_destino_nombre}</div>
                  <div className="precio">{dinero(cot.precio)}</div>
                </div>
                {cot.es_ejemplo && <span className="ejemplo">EJEMPLO</span>}
              </div>
              <p className="nota">{t("Precio cerrado: no cambia durante el viaje. El pago va directo a la conductora.", "Fixed price: it won't change during the ride. You pay the driver directly.")}</p>
              <div className="dos">
                <button className={`boton ${pago === "efectivo" ? "primario" : ""}`} onClick={() => setPago("efectivo")}>💵 {t("Efectivo", "Cash")}</button>
                <button className={`boton ${pago === "tarjeta" ? "primario" : ""}`} onClick={() => setPago("tarjeta")}>💳 {t("Tarjeta", "Card")}</button>
              </div>
              <div className="dos">
                <button className={`boton ${cuando === "ahora" ? "primario" : ""}`} onClick={() => setCuando("ahora")}>{t("Ahora", "Now")}</button>
                <button className={`boton ${cuando === "reservar" ? "primario" : ""}`} onClick={() => setCuando("reservar")}>🗓️ {t("Reservar", "Schedule")}</button>
              </div>
              {cuando === "reservar" && (
                <label>{t("Fecha y hora", "Date and time")}<input type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
              )}
              <button className="boton grande verde" disabled={enviando} onClick={() => void confirmar()}>
                {enviando ? "…" : t(`Confirmar por ${dinero(cot.precio)}`, `Confirm for ${dinero(cot.precio)}`)}
              </button>
            </>
          )}
        </div>
      )}
      {error && <div className="error" role="alert">{error}</div>}
    </>
  );
}

function ViajeActivo({ viaje, alCambiar }: { viaje: Viaje; alCambiar: () => void }) {
  const t = useT();
  const [codigo, setCodigo] = useState("");
  const [linea, setLinea] = useState("");
  useEffect(() => {
    void sb.rpc("mtbb_mi_codigo", { p_viaje: viaje.id }).then(({ data }) => setCodigo(String(data ?? "")));
    void sb.from("mtbb_config").select("valor").eq("clave", "linea_mujeres").maybeSingle().then(({ data }) => setLinea(typeof data?.valor === "string" ? data.valor : ""));
  }, [viaje.id]);
  const liga = `${location.origin}/v/${viaje.token_compartir}`;
  const estados: Record<string, string> = {
    solicitado: t("Buscando unidad… La central ya recibió tu solicitud.", "Finding a car… Dispatch has your request."),
    ofertado: t("Ofreciendo tu viaje a la unidad más cercana…", "Offering your ride to the nearest car…"),
    asignado: t("¡Unidad asignada!", "Car assigned!"),
    en_camino: t("Tu conductora va en camino.", "Your driver is on the way."),
    a_bordo: t("Viaje en curso.", "Ride in progress."),
  };
  const cancelar = async () => {
    if (!confirm(t("¿Cancelar el viaje?", "Cancel the ride?"))) return;
    await sb.rpc("mtbb_cancelar_viaje", { p_viaje: viaje.id });
    alCambiar();
  };
  const compartir = async () => {
    const texto = t("Sigue mi viaje en vivo: ", "Follow my ride live: ") + liga;
    if (navigator.share) { try { await navigator.share({ text: texto }); return; } catch { /* cancelado */ } }
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
  };
  return (
    <>
      <div className="tarjeta">
        <h2>{estados[viaje.estado] ?? viaje.estado}</h2>
        <div className="fila"><span>{viaje.origen_texto} → {viaje.destino_texto}</span></div>
        <div className="fila">
          <span className="precio" style={{ fontSize: 28 }}>{dinero(viaje.precio)}</span>
          {viaje.precio_es_ejemplo && <span className="ejemplo">EJEMPLO</span>}
          <span className="pastilla">{viaje.metodo_pago === "tarjeta" ? t("Tarjeta", "Card") : t("Efectivo", "Cash")}</span>
        </div>
      </div>
      <div className="tarjeta">
        <div className="nota">{t("Código de abordaje: díselo a tu conductora al subir.", "Boarding code: tell it to your driver when you get in.")}</div>
        <div className="codigo">{codigo || "····"}</div>
      </div>
      <Mapa alto={240} marcas={[
        { id: "o", lat: viaje.origen_lat, lng: viaje.origen_lng, tipo: "origen" },
        { id: "d", lat: viaje.destino_lat, lng: viaje.destino_lng, tipo: "destino" },
      ]} centro={[viaje.origen_lat, viaje.origen_lng]} />
      <button className="boton verde" onClick={() => void compartir()}>📤 {t("Compartir mi viaje en vivo", "Share my ride live")}</button>
      <div className="dos">
        <a className="boton peligro" href="tel:911">🆘 911</a>
        {linea
          ? <a className="boton" href={`tel:${linea.replace(/\D/g, "")}`}>📞 {t("Línea Mujeres", "Women's line")}</a>
          : <button className="boton" disabled>📞 {t("Línea Mujeres: PENDIENTE", "Women's line: PENDING")}</button>}
      </div>
      {["solicitado", "ofertado", "asignado", "en_camino"].includes(viaje.estado) && (
        <button className="boton" onClick={() => void cancelar()}>{t("Cancelar viaje", "Cancel ride")}</button>
      )}
    </>
  );
}

function Historial({ viajes }: { viajes: Viaje[] }) {
  const t = useT();
  const nombres: Record<string, string> = {
    solicitado: t("Solicitado", "Requested"), ofertado: t("Ofertado", "Offered"), asignado: t("Asignado", "Assigned"),
    en_camino: t("En camino", "On the way"), a_bordo: t("A bordo", "On board"), terminado: t("Terminado", "Completed"), cancelado: t("Cancelado", "Cancelled"),
  };
  if (!viajes.length) return <p className="nota">{t("Todavía no tienes viajes.", "No rides yet.")}</p>;
  return (
    <ul className="lista">
      {viajes.map((v) => (
        <li key={v.id}>
          <div>
            <div>{v.origen_texto} → {v.destino_texto}</div>
            <div className="nota">{fechaHora(v.programado_para ?? v.creado)}{v.programado_para ? ` · ${t("reservado", "scheduled")}` : ""}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div>{dinero(v.precio)}{v.precio_es_ejemplo ? " *" : ""}</div>
            <span className="pastilla">{nombres[v.estado] ?? v.estado}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
