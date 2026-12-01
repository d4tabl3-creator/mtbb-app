import { useCallback, useEffect, useMemo, useState } from "react";
import { Cargando, Encabezado } from "../componentes/Encabezado";
import { Mapa, type Marca } from "../componentes/Mapa";
import { Radio } from "../componentes/Radio";
import { useT } from "../lib/idioma";
import { esCentral, useSesion } from "../lib/sesion";
import { funcion, sb } from "../lib/supabase";
import { formatoTelefono, normalizaTelefono, pinValido } from "../lib/telefono";
import { dinero, fechaHora } from "../lib/formato";

export function Central() {
  const { perfil, cargando, salir } = useSesion();
  const t = useT();
  if (cargando) return <div className="pagina"><Encabezado /><Cargando /></div>;
  if (!perfil) return <EntrarCentral />;
  if (!esCentral(perfil.rol)) {
    return (
      <div className="pagina"><Encabezado />
        <main className="contenido">
          <p>{t("Esta cuenta no tiene acceso a la central.", "This account has no dispatch access.")}</p>
          <button className="boton" onClick={() => void salir()}>{t("Cerrar sesión", "Sign out")}</button>
        </main>
      </div>
    );
  }
  return <PanelCentral />;
}

function EntrarCentral() {
  const t = useT();
  const { entrarCentral } = useSesion();
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState("");
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try { await entrarCentral(correo, clave); }
    catch { setError(t("Correo o contraseña incorrectos.", "Wrong email or password.")); }
  };
  return (
    <div className="pagina"><Encabezado subtitulo={t("Central", "Dispatch")} />
      <main className="contenido">
        <h1>{t("Central de la Unión", "Union dispatch")}</h1>
        <form className="botones" onSubmit={enviar}>
          <label>{t("Correo", "Email")}<input type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} required /></label>
          <label>{t("Contraseña", "Password")}<input type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} required /></label>
          {error && <div className="error" role="alert">{error}</div>}
          <button className="boton grande primario">{t("Entrar", "Sign in")}</button>
        </form>
      </main>
    </div>
  );
}

interface FilaConductora {
  perfil_id: string; estado: string; activa: boolean;
  mtbb_perfiles: { nombre: string; telefono: string | null } | null;
  mtbb_unidades: { numero_economico: string; placas: string | null } | null;
}
interface Ubicacion { conductora_id: string; lat: number; lng: number; actualizado: string }
interface ViajeC {
  id: string; estado: string; precio: number; precio_es_ejemplo: boolean; origen_texto: string | null; destino_texto: string | null;
  origen_lat: number; origen_lng: number; creado: string; programado_para: string | null; metodo_pago: string;
}

function PanelCentral() {
  const t = useT();
  const { perfil } = useSesion();
  const [pestana, setPestana] = useState<"radio" | "mapa" | "viajes" | "socias" | "cuenta">("radio");
  const [conductoras, setConductoras] = useState<FilaConductora[]>([]);
  const [ubic, setUbic] = useState<Ubicacion[]>([]);
  const [viajes, setViajes] = useState<ViajeC[]>([]);

  const cargar = useCallback(async () => {
    const [c, u, v] = await Promise.all([
      sb.from("mtbb_conductoras").select("perfil_id, estado, activa, mtbb_perfiles(nombre, telefono), mtbb_unidades(numero_economico, placas)"),
      sb.from("mtbb_ubicaciones").select("conductora_id, lat, lng, actualizado"),
      sb.from("mtbb_viajes_app").select("id, estado, precio, precio_es_ejemplo, origen_texto, destino_texto, origen_lat, origen_lng, creado, programado_para, metodo_pago")
        .order("creado", { ascending: false }).limit(50),
    ]);
    setConductoras((c.data as unknown as FilaConductora[]) ?? []);
    setUbic((u.data as Ubicacion[]) ?? []);
    setViajes((v.data as ViajeC[]) ?? []);
  }, []);

  useEffect(() => {
    void cargar();
    const canal = sb.channel("central")
      .on("postgres_changes", { event: "*", schema: "public", table: "mtbb_ubicaciones" }, () => void cargar())
      .on("postgres_changes", { event: "*", schema: "public", table: "mtbb_conductoras" }, () => void cargar())
      .on("postgres_changes", { event: "*", schema: "public", table: "mtbb_viajes_app" }, () => void cargar())
      .subscribe();
    const respaldo = setInterval(() => void cargar(), 30_000);
    return () => { void sb.removeChannel(canal); clearInterval(respaldo); };
  }, [cargar]);

  const nombrePor = useMemo(() => new Map(conductoras.map((c) => [c.perfil_id, c])), [conductoras]);
  const marcas = useMemo<Marca[]>(() => [
    ...ubic.map((u) => {
      const c = nombrePor.get(u.conductora_id);
      return { id: u.conductora_id, lat: u.lat, lng: u.lng, tipo: c?.estado === "ocupada" ? "unidad-ocupada" as const : "unidad" as const,
        texto: c?.mtbb_unidades?.numero_economico ?? c?.mtbb_perfiles?.nombre ?? "" };
    }),
    ...viajes.filter((v) => v.estado === "solicitado").map((v) => ({ id: v.id, lat: v.origen_lat, lng: v.origen_lng, tipo: "viaje" as const, texto: dinero(v.precio) })),
  ], [ubic, viajes, nombrePor]);

  const pendientes = viajes.filter((v) => v.estado === "solicitado").length;
  const conectadas = conductoras.filter((c) => c.activa && c.estado !== "fuera").length;

  return (
    <div className="pagina"><Encabezado subtitulo={`${t("Central", "Dispatch")} · ${perfil!.nombre}`} salir />
      <main className="contenido ancho">
        <div className="pestanas">
          <button className={pestana === "radio" ? "activo" : ""} onClick={() => setPestana("radio")}>📻 {t("Radio", "Radio")}</button>
          <button className={pestana === "mapa" ? "activo" : ""} onClick={() => setPestana("mapa")}>🗺️ {t("Mapa en vivo", "Live map")} ({conectadas})</button>
          <button className={pestana === "viajes" ? "activo" : ""} onClick={() => setPestana("viajes")}>🚕 {t("Viajes", "Rides")}{pendientes ? ` (${pendientes})` : ""}</button>
          <button className={pestana === "socias" ? "activo" : ""} onClick={() => setPestana("socias")}>👩 {t("Socias", "Members")}</button>
          <button className={pestana === "cuenta" ? "activo" : ""} onClick={() => setPestana("cuenta")}>🔑 {t("Mi cuenta", "My account")}</button>
        </div>

        {/* El radio se mantiene montado aunque se cambie de pestaña, para no cortar la escucha. */}
        <div hidden={pestana !== "radio"}>
          <Radio yo={{ id: perfil!.id, nombre: perfil!.nombre, eco: "", rol: perfil!.rol, prioridad: true }} />
        </div>

        {pestana === "mapa" && (
          <>
            <Mapa marcas={marcas} alto="60vh" />
            <p className="nota">{t("■ rosa: disponible · ■ lila: ocupada · ● amarillo: viaje esperando unidad", "■ pink: available · ■ lilac: busy · ● yellow: ride waiting")}</p>
          </>
        )}

        {pestana === "viajes" && (
          <ul className="lista">
            {viajes.length === 0 && <li>{t("Sin viajes todavía.", "No rides yet.")}</li>}
            {viajes.map((v) => (
              <li key={v.id}>
                <div>
                  <div>{v.origen_texto} → {v.destino_texto}</div>
                  <div className="nota">{fechaHora(v.programado_para ?? v.creado)} · {v.metodo_pago}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div>{dinero(v.precio)} {v.precio_es_ejemplo && <span className="ejemplo">EJEMPLO</span>}</div>
                  <span className="pastilla">{v.estado}</span>
                </div>
              </li>
            ))}
          </ul>
        )}

        {pestana === "socias" && <Socias conductoras={conductoras} esAdmin={perfil!.rol === "admin"} alCambiar={cargar} ubic={ubic} />}
        {pestana === "cuenta" && <MiCuenta />}
      </main>
    </div>
  );
}

function Socias({ conductoras, esAdmin, alCambiar, ubic }: { conductoras: FilaConductora[]; esAdmin: boolean; alCambiar: () => void; ubic: Ubicacion[] }) {
  const t = useT();
  const [f, setF] = useState({ nombre: "", telefono: "", pin: "", numero_economico: "", placas: "", marca: "", modelo: "", color: "" });
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const vista = new Map(ubic.map((u) => [u.conductora_id, u.actualizado]));

  const alta = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(""); setError("");
    if (!normalizaTelefono(f.telefono)) { setError(t("Teléfono a 10 dígitos.", "10-digit phone.")); return; }
    if (!pinValido(f.pin)) { setError(t("El PIN debe tener 6 dígitos.", "PIN must be 6 digits.")); return; }
    try {
      await funcion("mtbb-cuentas", { accion: "conductora_alta", ...f });
      setMsg(t(`Listo. ${f.nombre} entra con su teléfono y el PIN ${f.pin}.`, `Done. ${f.nombre} signs in with her phone and PIN ${f.pin}.`));
      setF({ nombre: "", telefono: "", pin: "", numero_economico: "", placas: "", marca: "", modelo: "", color: "" });
      alCambiar();
    } catch (err) { setError((err as Error).message); }
  };

  const nuevoPin = async (id: string, nombre: string) => {
    const pin = prompt(t(`Nuevo PIN de 6 dígitos para ${nombre}`, `New 6-digit PIN for ${nombre}`)) ?? "";
    if (!pin) return;
    if (!pinValido(pin)) { alert(t("El PIN debe tener 6 dígitos.", "PIN must be 6 digits.")); return; }
    try { await funcion("mtbb-cuentas", { accion: "conductora_pin", conductora_id: id, pin }); alert(t("PIN cambiado.", "PIN changed.")); }
    catch (err) { alert((err as Error).message); }
  };

  const activar = async (id: string, activa: boolean) => {
    try { await funcion("mtbb-cuentas", { accion: "conductora_activa", conductora_id: id, activa }); alCambiar(); }
    catch (err) { alert((err as Error).message); }
  };

  const pinAleatorio = () => {
    const a = new Uint32Array(1); crypto.getRandomValues(a);
    setF({ ...f, pin: String(a[0] % 1_000_000).padStart(6, "0") });
  };

  return (
    <div className="rejilla-central">
      {esAdmin ? (
        <form className="tarjeta" onSubmit={alta}>
          <h3>{t("Alta de conductora", "Add driver")}</h3>
          <label>{t("Nombre", "Name")}<input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} required /></label>
          <label>{t("Teléfono", "Phone")}<input inputMode="tel" value={f.telefono} onChange={(e) => setF({ ...f, telefono: e.target.value })} required /></label>
          <label>{t("PIN (6 dígitos)", "PIN (6 digits)")}
            <div className="fila"><input inputMode="numeric" value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, "").slice(0, 6) })} required />
              <button type="button" className="boton chico" onClick={pinAleatorio}>🎲</button></div>
          </label>
          <label>{t("Número económico", "Unit number")}<input value={f.numero_economico} onChange={(e) => setF({ ...f, numero_economico: e.target.value })} required /></label>
          <div className="dos">
            <label>{t("Placas", "Plates")}<input value={f.placas} onChange={(e) => setF({ ...f, placas: e.target.value })} /></label>
            <label>{t("Color", "Color")}<input value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></label>
            <label>{t("Marca", "Make")}<input value={f.marca} onChange={(e) => setF({ ...f, marca: e.target.value })} /></label>
            <label>{t("Modelo", "Model")}<input value={f.modelo} onChange={(e) => setF({ ...f, modelo: e.target.value })} /></label>
          </div>
          {error && <div className="error">{error}</div>}
          {msg && <div className="aviso">{msg}</div>}
          <button className="boton primario">{t("Dar de alta", "Add")}</button>
        </form>
      ) : <p className="nota">{t("Solo la administradora da de alta socias.", "Only the administrator can add members.")}</p>}
      <ul className="lista">
        {conductoras.map((c) => (
          <li key={c.perfil_id} style={{ opacity: c.activa ? 1 : 0.5 }}>
            <div>
              <div><strong>{c.mtbb_perfiles?.nombre}</strong> · {c.mtbb_unidades?.numero_economico}</div>
              <div className="nota">{formatoTelefono(c.mtbb_perfiles?.telefono)} · {c.mtbb_unidades?.placas ?? ""}
                {vista.get(c.perfil_id) ? ` · 📍 ${fechaHora(vista.get(c.perfil_id))}` : ""}</div>
            </div>
            <div style={{ display: "grid", gap: 6, justifyItems: "end" }}>
              <span className={`pastilla ${c.estado}`}>{!c.activa ? t("baja", "inactive") : c.estado === "disponible" ? t("disponible", "available") : c.estado === "ocupada" ? t("ocupada", "busy") : t("fuera", "off duty")}</span>
              {esAdmin && (
                <div className="fila">
                  <button className="boton chico" onClick={() => void nuevoPin(c.perfil_id, c.mtbb_perfiles?.nombre ?? "")}>PIN</button>
                  <button className="boton chico" onClick={() => void activar(c.perfil_id, !c.activa)}>{c.activa ? t("Baja", "Deactivate") : t("Alta", "Activate")}</button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MiCuenta() {
  const t = useT();
  const [clave, setClave] = useState("");
  const [msg, setMsg] = useState("");
  const cambiar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (clave.length < 10) { setMsg(t("Mínimo 10 caracteres.", "At least 10 characters.")); return; }
    const { error } = await sb.auth.updateUser({ password: clave });
    setMsg(error ? t("No se pudo cambiar.", "Could not change it.") : t("Contraseña cambiada ✓", "Password changed ✓"));
    setClave("");
  };
  return (
    <form className="tarjeta" onSubmit={cambiar} style={{ maxWidth: 420 }}>
      <h3>{t("Cambiar mi contraseña", "Change my password")}</h3>
      <input type="password" autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} />
      {msg && <div className="nota">{msg}</div>}
      <button className="boton primario">{t("Guardar", "Save")}</button>
    </form>
  );
}
