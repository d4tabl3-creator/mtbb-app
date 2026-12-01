import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useT } from "../lib/idioma";
import { CanalRadio, mantenerPantalla, type Persona, prepararTonos, soportaWakeLock, type Yo } from "../lib/radio";

const CIERRE_PRIVADO_MS = 3 * 60_000;

export function Radio({ yo, compacto = false }: { yo: Yo; compacto?: boolean }) {
  const t = useT();
  const [, refrescar] = useReducer((x: number) => x + 1, 0);
  const audioRef = useRef<HTMLDivElement>(null);
  const general = useRef<CanalRadio | null>(null);
  const privado = useRef<CanalRadio | null>(null);
  const [con, setCon] = useState<Persona | null>(null); // persona del canal privado
  const [activo, setActivo] = useState<"general" | "privado">("general");
  const [aviso, setAviso] = useState("");
  const [presionado, setPresionado] = useState(false);
  const [encendido, setEncendido] = useState(false);

  const abrirPrivado = useCallback(async (p: Persona, invitar: boolean) => {
    if (!audioRef.current) return;
    if (privado.current && con?.id === p.id) { setActivo("privado"); return; }
    await privado.current?.cerrar();
    const c = new CanalRadio({ canal: "dm", con: p.id, yo, contenedorAudio: audioRef.current, alCambiar: refrescar,
      alPerderTurno: () => setAviso(t("Te interrumpieron", "You were interrupted")) });
    privado.current = c;
    setCon(p);
    setActivo("privado");
    await c.conectar();
    if (invitar) await general.current?.invitar(p.id);
  }, [con?.id, t, yo]);

  const cerrarPrivado = useCallback(async () => {
    await privado.current?.cerrar();
    privado.current = null;
    setCon(null);
    setActivo("general");
  }, []);

  // La invitación llega por el general: se abre el privado solo, sin tocar nada.
  const abrirPrivadoRef = useRef(abrirPrivado);
  abrirPrivadoRef.current = abrirPrivado;

  const encender = async () => {
    if (!audioRef.current) return;
    prepararTonos();
    setEncendido(true);
    await mantenerPantalla(true);
    const g = new CanalRadio({
      canal: "general", yo, contenedorAudio: audioRef.current, alCambiar: refrescar,
      alInvitar: (de) => { void abrirPrivadoRef.current(de, false); },
      alPerderTurno: (q) => setAviso(q ? t(`Te interrumpió ${q.nombre}`, `Interrupted by ${q.nombre}`) : ""),
    });
    general.current = g;
    await g.conectar();
    try { await g.activarAudio(); } catch { /* se ofrece botón */ }
  };

  // Recuperar la pantalla encendida al volver a la app; cerrar todo al salir.
  useEffect(() => {
    const vis = () => { if (document.visibilityState === "visible" && encendido) void mantenerPantalla(true); };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, [encendido]);
  useEffect(() => () => {
    void general.current?.cerrar();
    void privado.current?.cerrar();
    void mantenerPantalla(false);
  }, []);

  // El privado se cierra solo tras 3 min sin actividad.
  useEffect(() => {
    if (!con) return;
    const id = setInterval(() => {
      const c = privado.current;
      if (c && !c.hablando && Date.now() - c.ultimaActividad > CIERRE_PRIVADO_MS) void cerrarPrivado();
    }, 15_000);
    return () => clearInterval(id);
  }, [con, cerrarPrivado]);

  useEffect(() => {
    if (!aviso) return;
    const id = setTimeout(() => setAviso(""), 4000);
    return () => clearTimeout(id);
  }, [aviso]);

  const canal = activo === "privado" && privado.current ? privado.current : general.current;
  const g = general.current;

  const presionar = async () => {
    if (!canal) return;
    setPresionado(true);
    const r = await canal.presionar();
    if (r === "ocupado") setAviso(t("Canal ocupado", "Channel busy"));
    if (r === "sin_conexion") setAviso(t("Sin conexión", "No connection"));
  };
  const soltar = () => {
    setPresionado(false);
    void canal?.soltar();
  };

  if (!encendido) {
    return (
      <section className="radio">
        <div ref={audioRef} hidden />
        <button className="boton grande activar" onClick={encender}>🎙️ {t("Activar radio", "Turn on radio")}</button>
        <p className="nota">
          {t(
            "En esta versión el radio se escucha con la app abierta y la pantalla encendida. Con el teléfono bloqueado llegará en la app de tiendas (Fase 2).",
            "In this version the radio plays with the app open and the screen on. Locked-phone listening comes with the store app (Phase 2).",
          )}
        </p>
      </section>
    );
  }

  const turno = canal?.turno ?? null;
  const yoHablo = !!canal?.hablando;
  const ocupado = !!turno && turno.id !== yo.id;
  const conexion = canal?.conexion ?? "conectando";
  const estadoTexto: Record<string, string> = {
    conectado: t("Conectada", "Connected"),
    conectando: t("Conectando…", "Connecting…"),
    reconectando: t("Reconectando…", "Reconnecting…"),
    desconectado: t("Sin conexión, reintentando…", "Disconnected, retrying…"),
    error: t("Sin conexión, reintentando…", "Disconnected, retrying…"),
  };
  const personas = g?.personas() ?? [];
  const privadoOcupado = privado.current?.turno && privado.current.turno.id !== yo.id;

  return (
    <section className={`radio ${compacto ? "compacto" : ""}`}>
      <div ref={audioRef} hidden />
      <div className={`conexion ${conexion}`} role="status">
        <span className="punto" /> {estadoTexto[conexion]}
        {g?.ultimoError && conexion !== "conectado" ? <small> · {g.ultimoError}</small> : null}
      </div>
      {!soportaWakeLock() && (
        <p className="nota">{t("Deja la pantalla encendida para seguir escuchando.", "Keep the screen on to keep listening.")}</p>
      )}
      {g && !g.puedeReproducir && (
        <button className="boton" onClick={() => g.activarAudio()}>🔊 {t("Toca para escuchar", "Tap to listen")}</button>
      )}

      <div className="canales" role="tablist">
        <button role="tab" aria-selected={activo === "general"} className={activo === "general" ? "activo" : ""} onClick={() => setActivo("general")}>
          📻 {t("General", "General")}
        </button>
        {con && (
          <button role="tab" aria-selected={activo === "privado"} className={`${activo === "privado" ? "activo" : ""} ${privadoOcupado ? "suena" : ""}`} onClick={() => setActivo("privado")}>
            🔒 {con.nombre}{con.eco ? ` · ${con.eco}` : ""}
            <span className="cerrar" role="button" aria-label={t("Cerrar privado", "Close private")} onClick={(e) => { e.stopPropagation(); void cerrarPrivado(); }}>✕</span>
          </button>
        )}
      </div>

      <div className={`hablante ${turno ? "si" : ""} ${turno?.prioridad ? "prioridad" : ""}`} aria-live="polite">
        {turno ? (
          <>
            <span className="onda" />
            <strong>{turno.id === yo.id ? t("Estás hablando", "You are talking") : turno.nombre}</strong>
            {turno.eco && turno.id !== yo.id ? <span className="eco">{turno.eco}</span> : null}
            {turno.prioridad && turno.id !== yo.id ? <span className="etiqueta">{t("Central", "Dispatch")}</span> : null}
          </>
        ) : (
          <span>{t("Canal libre", "Channel clear")}</span>
        )}
      </div>

      {aviso && <div className="aviso" role="alert">{aviso}</div>}

      <button
        className={`ptt ${yoHablo ? "hablando" : ""} ${ocupado && !yo.prioridad ? "ocupado" : ""} ${presionado ? "presionado" : ""}`}
        disabled={conexion !== "conectado"}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); void presionar(); }}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); void presionar(); } }}
        onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") soltar(); }}
        aria-label={t("Mantén presionado para hablar", "Hold to talk")}
      >
        <span className="icono">🎙️</span>
        <span>
          {yoHablo
            ? t("Hablando… suelta para terminar", "Talking… release to stop")
            : ocupado && !yo.prioridad
              ? t("Ocupado", "Busy")
              : ocupado && yo.prioridad
                ? t("Mantén para interrumpir", "Hold to interrupt")
                : t("Mantén presionado para hablar", "Hold to talk")}
        </span>
        <small>{activo === "privado" && con ? t(`Privado con ${con.nombre}`, `Private with ${con.nombre}`) : yo.prioridad ? t("A todas las unidades", "To all units") : t("Canal general", "General channel")}</small>
      </button>

      {!compacto && (
        <div className="conectadas">
          <h3>{t("Conectadas", "Online")} ({personas.length + 1})</h3>
          <ul>
            <li className="yo">{yo.nombre}{yo.eco ? ` · ${yo.eco}` : ""} <em>({t("tú", "you")})</em></li>
            {personas.map((p) => (
              <li key={p.id} className={g?.turno?.id === p.id ? "habla" : ""}>
                <span>{p.nombre}{p.eco ? ` · ${p.eco}` : ""}{p.rol === "central" || p.rol === "admin" ? ` · ${t("Central", "Dispatch")}` : ""}</span>
                <button className="boton chico" onClick={() => void abrirPrivado(p, true)}>🔒 {t("Privado", "Private")}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
