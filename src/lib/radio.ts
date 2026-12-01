// Motor del radio «presiona y habla» sobre LiveKit (WebRTC).
// Una instancia = un canal (sala). El micrófono se publica en silencio al conectar
// y solo se abre mientras se mantiene presionado el botón.
import {
  ConnectionState,
  type Participant,
  type RemoteAudioTrack,
  type RemoteParticipant,
  type RemoteTrack,
  Room,
  RoomEvent,
  Track,
} from "livekit-client";
import { funcion, sb } from "./supabase";
import { aplicar, codifica, decodifica, type Estado, MAX_MS, puedoTomar, salio, vigente } from "./turno";

export interface Persona {
  id: string;
  nombre: string;
  eco: string;
  rol: string;
}

export interface Yo extends Persona {
  prioridad: boolean; // la central interrumpe
}

export type Conexion = "desconectado" | "conectando" | "conectado" | "reconectando" | "error";
export type Resultado = "ok" | "ocupado" | "sin_conexion";

const TEMA_TURNO = "turno";
const TEMA_INVITA = "invita";

export function personaDe(p: Participant): Persona {
  let meta: { rol?: string; eco?: string } = {};
  try { meta = JSON.parse(p.metadata || "{}"); } catch { /* */ }
  return { id: p.identity, nombre: p.name || "—", eco: meta.eco ?? "", rol: meta.rol ?? "" };
}

// ── Tonos cortos (sin archivos de audio) ──
let ctxAudio: AudioContext | null = null;
export function prepararTonos() {
  try {
    ctxAudio ??= new AudioContext();
    if (ctxAudio.state === "suspended") void ctxAudio.resume();
  } catch { /* navegador sin Web Audio */ }
}
export function tono(frecuencia: number, ms: number, veces = 1) {
  if (!ctxAudio) return;
  for (let i = 0; i < veces; i++) {
    const t0 = ctxAudio.currentTime + i * (ms / 1000 + 0.06);
    const o = ctxAudio.createOscillator();
    const g = ctxAudio.createGain();
    o.frequency.value = frecuencia;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
    o.connect(g).connect(ctxAudio.destination);
    o.start(t0);
    o.stop(t0 + ms / 1000 + 0.02);
  }
}
export const tonoOcupado = () => tono(420, 90, 3);
export const tonoInicio = () => tono(1200, 60);
export const tonoFin = () => tono(800, 60);

export interface OpcionesCanal {
  canal: "general" | "dm";
  con?: string; // id de la otra persona (canal privado)
  yo: Yo;
  contenedorAudio: HTMLElement;
  alCambiar: () => void;
  alInvitar?: (de: Persona) => void;
  alPerderTurno?: (quien: Persona | null) => void;
}

export class CanalRadio {
  readonly room = new Room({
    adaptiveStream: false,
    dynacast: false,
    disconnectOnPageLeave: true,
    audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  sala = "";
  conexion: Conexion = "desconectado";
  turno: Estado = null;
  hablando = false;
  ultimoError = "";
  ultimaActividad = Date.now();
  private latido: ReturnType<typeof setInterval> | null = null;
  private reloj: ReturnType<typeof setInterval> | null = null;
  private reintentos = 0;
  private cerrado = false;
  private eventoId: number | null = null;
  private audios = new Set<HTMLMediaElement>();

  constructor(private o: OpcionesCanal) {
    const r = this.room;
    r.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub, p: RemoteParticipant) => {
      if (track.kind !== Track.Kind.Audio) return;
      const el = track.attach();
      el.dataset.participante = p.identity;
      this.audios.add(el);
      this.o.contenedorAudio.appendChild(el);
      this.aplicarVolumenes();
    });
    r.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      track.detach().forEach((el) => { this.audios.delete(el); el.remove(); });
    });
    r.on(RoomEvent.ParticipantConnected, () => this.avisar());
    r.on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
      this.turno = salio(this.turno, p.identity);
      this.aplicarVolumenes();
      this.avisar();
    });
    r.on(RoomEvent.DataReceived, (datos: Uint8Array, p?: RemoteParticipant, _k?: unknown, tema?: string) => {
      if (!p) return;
      if (tema === TEMA_INVITA) { this.o.alInvitar?.(personaDe(p)); return; }
      if (tema !== TEMA_TURNO) return;
      const m = decodifica(datos);
      if (!m || m.id !== p.identity) return; // nadie puede hablar a nombre de otra persona
      this.recibir(m);
    });
    r.on(RoomEvent.Reconnecting, () => { this.conexion = "reconectando"; void this.soltar(); this.avisar(); });
    r.on(RoomEvent.Reconnected, () => { this.conexion = "conectado"; this.reintentos = 0; this.avisar(); });
    r.on(RoomEvent.Disconnected, () => {
      this.conexion = "desconectado";
      this.hablando = false;
      this.detenerLatido();
      this.avisar();
      if (!this.cerrado) this.programarReintento();
    });
    r.on(RoomEvent.AudioPlaybackStatusChanged, () => this.avisar());
  }

  get puedeReproducir() {
    return this.room.canPlaybackAudio;
  }

  personas(): Persona[] {
    const lista = [...this.room.remoteParticipants.values()].map(personaDe);
    return lista.sort((a, b) => a.nombre.localeCompare(b.nombre));
  }

  async conectar(): Promise<void> {
    this.cerrado = false;
    this.conexion = "conectando";
    this.avisar();
    try {
      const { url, token, sala } = await funcion<{ url: string; token: string; sala: string }>(
        "mtbb-radio-token",
        { canal: this.o.canal, con: this.o.con },
      );
      this.sala = sala;
      await this.room.connect(url, token, { autoSubscribe: true });
      // Micrófono publicado y en silencio: así al presionar se abre al instante.
      await this.room.localParticipant.setMicrophoneEnabled(true);
      await this.room.localParticipant.setMicrophoneEnabled(false);
      this.conexion = "conectado";
      this.reintentos = 0;
      this.ultimoError = "";
      this.reloj ??= setInterval(() => this.revisarVencimiento(), 1000);
    } catch (e) {
      this.ultimoError = e instanceof Error ? e.message : String(e);
      this.conexion = "error";
      if (!this.cerrado) this.programarReintento();
    }
    this.avisar();
  }

  async activarAudio() {
    await this.room.startAudio();
    this.avisar();
  }

  /** Presionar el botón. */
  async presionar(): Promise<Resultado> {
    if (this.conexion !== "conectado") return "sin_conexion";
    const ahora = Date.now();
    const yo = this.o.yo;
    if (!puedoTomar(this.turno, yo.id, yo.prioridad, ahora)) {
      tonoOcupado();
      return "ocupado";
    }
    const m = { t: "toma" as const, id: yo.id, nombre: yo.nombre, eco: yo.eco, prio: yo.prioridad, ts: ahora };
    this.turno = aplicar(this.turno, m, ahora);
    this.hablando = true;
    this.ultimaActividad = ahora;
    this.aplicarVolumenes();
    this.avisar();
    tonoInicio();
    await this.publicar(TEMA_TURNO, codifica(m));
    await this.room.localParticipant.setMicrophoneEnabled(true);
    if (!this.hablando) {
      // Soltó antes de que el micrófono abriera.
      await this.room.localParticipant.setMicrophoneEnabled(false);
      return "ok";
    }
    this.latido = setInterval(() => {
      const t = Date.now();
      if (this.turno && t - this.turno.desde > MAX_MS - 1000) { void this.soltar(); return; }
      const s = { ...m, t: "sigo" as const };
      this.turno = aplicar(this.turno, s, t);
      void this.publicar(TEMA_TURNO, codifica(s));
    }, 1000);
    void this.registrarInicio();
    return "ok";
  }

  /** Soltar el botón. */
  async soltar(): Promise<void> {
    if (!this.hablando) return;
    this.hablando = false;
    this.detenerLatido();
    const yo = this.o.yo.id;
    this.turno = aplicar(this.turno, { t: "suelta", id: yo }, Date.now());
    this.avisar();
    tonoFin();
    try { await this.room.localParticipant.setMicrophoneEnabled(false); } catch { /* */ }
    await this.publicar(TEMA_TURNO, codifica({ t: "suelta", id: yo }));
    void this.registrarFin();
  }

  /** Avisar a otra persona (por este canal) que abra el canal privado conmigo. */
  async invitar(id: string) {
    await this.publicar(TEMA_INVITA, new TextEncoder().encode("{}"), [id]);
  }

  async cerrar() {
    this.cerrado = true;
    await this.soltar();
    this.detenerLatido();
    if (this.reloj) clearInterval(this.reloj);
    this.reloj = null;
    await this.room.disconnect();
    this.audios.forEach((el) => el.remove());
    this.audios.clear();
  }

  // ── internos ──

  private recibir(m: Parameters<typeof aplicar>[1]) {
    const antes = this.turno;
    this.turno = aplicar(this.turno, m, Date.now());
    this.ultimaActividad = Date.now();
    if (this.hablando && this.turno && this.turno.id !== this.o.yo.id) {
      // Me ganaron la palabra (la central interrumpió o presionamos a la vez).
      void this.soltar().then(() => this.o.alPerderTurno?.(this.turno ? { ...this.turno, rol: "" } : null));
    }
    if (antes?.id !== this.turno?.id) this.aplicarVolumenes();
    this.avisar();
  }

  private revisarVencimiento() {
    const v = vigente(this.turno, Date.now());
    if (v !== this.turno) {
      this.turno = v;
      this.aplicarVolumenes();
      this.avisar();
    }
  }

  /** Solo se escucha a quien tiene la palabra. */
  private aplicarVolumenes() {
    for (const p of this.room.remoteParticipants.values()) {
      const pub = p.getTrackPublication(Track.Source.Microphone);
      const t = pub?.track as RemoteAudioTrack | undefined;
      t?.setVolume(this.turno?.id === p.identity ? 1 : 0);
    }
  }

  private async publicar(tema: string, datos: Uint8Array, destinos?: string[]) {
    if (this.room.state !== ConnectionState.Connected) return;
    try {
      await this.room.localParticipant.publishData(datos, { reliable: true, topic: tema, destinationIdentities: destinos });
    } catch { /* se reintenta con el siguiente latido */ }
  }

  private detenerLatido() {
    if (this.latido) clearInterval(this.latido);
    this.latido = null;
  }

  private programarReintento() {
    const espera = Math.min(30_000, 1000 * 2 ** this.reintentos++);
    setTimeout(() => { if (!this.cerrado && this.conexion !== "conectado") void this.conectar(); }, espera);
  }

  private async registrarInicio() {
    const { data } = await sb.from("mtbb_radio_eventos")
      .insert({ canal: this.o.canal === "general" ? "general" : "privado", usuario_id: this.o.yo.id })
      .select("id").single();
    this.eventoId = (data as { id: number } | null)?.id ?? null;
  }

  private async registrarFin() {
    if (this.eventoId == null) return;
    const id = this.eventoId;
    this.eventoId = null;
    await sb.from("mtbb_radio_eventos").update({ fin: new Date().toISOString() }).eq("id", id);
  }

  private avisar() {
    this.o.alCambiar();
  }
}

// ── Pantalla encendida mientras el radio está activo (Wake Lock API) ──
let candado: WakeLockSentinel | null = null;
export async function mantenerPantalla(activo: boolean) {
  try {
    if (activo && "wakeLock" in navigator) {
      candado = await navigator.wakeLock.request("screen");
    } else if (!activo && candado) {
      await candado.release();
      candado = null;
    }
  } catch { /* el navegador no lo permite; se avisa en pantalla */ }
}
export const soportaWakeLock = () => typeof navigator !== "undefined" && "wakeLock" in navigator;
