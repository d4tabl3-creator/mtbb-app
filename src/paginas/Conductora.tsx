import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Cargando, Encabezado } from "../componentes/Encabezado";
import { Radio } from "../componentes/Radio";
import { useT } from "../lib/idioma";
import { useSesion } from "../lib/sesion";
import { sb } from "../lib/supabase";
import { pinValido } from "../lib/telefono";

type EstadoC = "disponible" | "ocupada" | "fuera";

export function Conductora() {
  const { perfil, cargando } = useSesion();
  if (cargando) return <div className="pagina"><Encabezado /><Cargando /></div>;
  if (!perfil) return <EntrarConductora />;
  if (perfil.rol !== "conductora") return <OtraCuenta />;
  return <PanelConductora />;
}

function OtraCuenta() {
  const t = useT();
  const { salir } = useSesion();
  return (
    <div className="pagina"><Encabezado />
      <main className="contenido">
        <p>{t("Esta sesión no es de conductora.", "This session is not a driver account.")}</p>
        <button className="boton" onClick={() => void salir()}>{t("Cerrar sesión", "Sign out")}</button>
        <Link className="boton" to="/">{t("Inicio", "Home")}</Link>
      </main>
    </div>
  );
}

function EntrarConductora() {
  const t = useT();
  const { entrarConductora } = useSesion();
  const [tel, setTel] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!pinValido(pin)) { setError(t("El PIN tiene 6 dígitos.", "The PIN has 6 digits.")); return; }
    setEnviando(true);
    try {
      await entrarConductora(tel, pin);
    } catch (err) {
      setError((err as Error).message === "tel"
        ? t("Escribe tu teléfono a 10 dígitos.", "Enter your 10-digit phone.")
        : t("Teléfono o PIN incorrectos.", "Wrong phone or PIN."));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="pagina"><Encabezado subtitulo={t("Conductoras", "Drivers")} />
      <main className="contenido">
        <h1>{t("Entrar como conductora", "Driver sign in")}</h1>
        <form className="botones" onSubmit={enviar}>
          <label>{t("Teléfono", "Phone")}
            <input inputMode="tel" autoComplete="tel" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="322 123 4567" required />
          </label>
          <label>{t("PIN de 6 dígitos", "6-digit PIN")}
            <input className="pin" inputMode="numeric" autoComplete="current-password" type="password" maxLength={6} value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} required />
          </label>
          {error && <div className="error" role="alert">{error}</div>}
          <button className="boton grande primario" disabled={enviando}>{enviando ? t("Entrando…", "Signing in…") : t("Entrar", "Sign in")}</button>
        </form>
        <p className="nota">{t("¿Olvidaste tu PIN? Pídele a la central que te asigne uno nuevo.", "Forgot your PIN? Ask dispatch for a new one.")}</p>
      </main>
    </div>
  );
}

function PanelConductora() {
  const t = useT();
  const { perfil } = useSesion();
  const [estado, setEstado] = useState<EstadoC>("fuera");
  const [eco, setEco] = useState("");
  const [error, setError] = useState("");
  const [ubic, setUbic] = useState<string>("");
  const ultimaPos = useRef<GeolocationPosition | null>(null);

  useEffect(() => {
    void (async () => {
      const { data } = await sb.from("mtbb_conductoras").select("estado, mtbb_unidades(numero_economico)").eq("perfil_id", perfil!.id).maybeSingle();
      if (data) {
        setEstado(data.estado as EstadoC);
        setEco((data as unknown as { mtbb_unidades?: { numero_economico?: string } }).mtbb_unidades?.numero_economico ?? "");
      }
    })();
  }, [perfil]);

  // Ubicación en vivo solo mientras está disponible u ocupada.
  useEffect(() => {
    if (estado === "fuera" || !("geolocation" in navigator)) { setUbic(""); return; }
    let segundos = 8;
    void sb.from("mtbb_config").select("valor").eq("clave", "ubicacion_segundos").maybeSingle()
      .then(({ data }) => { const v = Number(data?.valor); if (v >= 5 && v <= 10) segundos = v; });
    const vigia = navigator.geolocation.watchPosition(
      (p) => { ultimaPos.current = p; },
      (e) => setUbic(e.code === 1 ? t("Activa el permiso de ubicación.", "Allow location access.") : t("Buscando señal GPS…", "Looking for GPS…")),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    let ultimoEnvio = 0;
    const id = setInterval(async () => {
      const p = ultimaPos.current;
      if (!p || Date.now() - ultimoEnvio < segundos * 1000) return;
      ultimoEnvio = Date.now();
      const { error: e } = await sb.rpc("mtbb_reportar_ubicacion", {
        p_lat: p.coords.latitude, p_lng: p.coords.longitude, p_rumbo: p.coords.heading ?? null,
      });
      setUbic(e ? t("No se pudo enviar la ubicación.", "Could not send location.") : t("Ubicación enviada ✓", "Location sent ✓"));
    }, 1000);
    return () => { navigator.geolocation.clearWatch(vigia); clearInterval(id); };
  }, [estado, t]);

  const cambiar = async (e: EstadoC) => {
    setError("");
    const anterior = estado;
    setEstado(e);
    const { error: err } = await sb.rpc("mtbb_cambiar_estado", { p_estado: e });
    if (err) { setEstado(anterior); setError(t("No se pudo cambiar el estado.", "Could not change status.")); }
  };

  return (
    <div className="pagina"><Encabezado subtitulo={`${perfil!.nombre}${eco ? ` · ${eco}` : ""}`} salir />
      <main className="contenido">
        <div className="estados" role="group" aria-label={t("Estado", "Status")}>
          {(["disponible", "ocupada", "fuera"] as EstadoC[]).map((e) => (
            <button key={e} className={`${e} ${estado === e ? "activo" : ""}`} aria-pressed={estado === e} onClick={() => void cambiar(e)}>
              {e === "disponible" ? t("Disponible", "Available") : e === "ocupada" ? t("Ocupada", "Busy") : t("Fuera de servicio", "Off duty")}
            </button>
          ))}
        </div>
        {error && <div className="error">{error}</div>}
        {ubic && <p className="nota">📍 {ubic}</p>}
        <Radio yo={{ id: perfil!.id, nombre: perfil!.nombre, eco, rol: "conductora", prioridad: false }} />
        <p className="nota">{t("Ofertas de viaje: llegan en el Hito 3.", "Ride offers: coming in Milestone 3.")}</p>
      </main>
    </div>
  );
}
