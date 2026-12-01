// Turno de palabra del radio: solo una persona habla a la vez por canal.
// Lógica pura (sin red) para poder probarla. Cada teléfono aplica las mismas reglas
// a los mismos mensajes, así todos llegan al mismo resultado.
//
// Mensajes por la sala:  toma (quiero hablar) · sigo (sigo hablando, cada segundo) · suelta (terminé)
// Reglas:
//  1. Si el canal está libre, la primera «toma» gana.
//  2. Si dos presionan casi al mismo tiempo, gana la marca de tiempo menor; si empatan, el id menor.
//  3. La central (prioridad) interrumpe a cualquiera que no sea prioridad.
//  4. Si quien habla deja de mandar «sigo» por VENCE_MS (se cortó la señal), el canal se libera solo.
//  5. Nadie puede hablar más de MAX_MS seguidos (evita botón atorado).

export const VENCE_MS = 4000;
export const MAX_MS = 90_000;

export interface Hablante {
  id: string;
  nombre: string;
  eco: string;
  prioridad: boolean;
  ts: number; // cuándo tomó la palabra (reloj de quien habla)
  visto: number; // última señal recibida (reloj local)
  desde: number; // cuándo empezó a hablar (reloj local)
}

export type MensajeTurno =
  | { t: "toma"; id: string; nombre: string; eco: string; prio: boolean; ts: number }
  | { t: "sigo"; id: string; nombre: string; eco: string; prio: boolean; ts: number }
  | { t: "suelta"; id: string };

export type Estado = Hablante | null;

export function vigente(e: Estado, ahora: number): Estado {
  if (!e) return null;
  if (ahora - e.visto > VENCE_MS) return null;
  if (ahora - e.desde > MAX_MS) return null;
  return e;
}

/** ¿El candidato le gana al que tiene la palabra? */
export function ganaA(candidato: Pick<Hablante, "id" | "prioridad" | "ts">, actual: Pick<Hablante, "id" | "prioridad" | "ts">): boolean {
  if (candidato.id === actual.id) return true;
  if (candidato.prioridad !== actual.prioridad) return candidato.prioridad;
  if (candidato.ts !== actual.ts) return candidato.ts < actual.ts;
  return candidato.id < actual.id;
}

/** ¿Puedo tomar la palabra ahora? */
export function puedoTomar(e: Estado, yo: string, prioridad: boolean, ahora: number): boolean {
  const v = vigente(e, ahora);
  if (!v || v.id === yo) return true;
  return prioridad && !v.prioridad;
}

/** Aplica un mensaje recibido (o propio) y devuelve el nuevo estado. */
export function aplicar(e: Estado, m: MensajeTurno, ahora: number): Estado {
  const v = vigente(e, ahora);
  if (m.t === "suelta") return v && v.id === m.id ? null : v;
  const nuevo: Hablante = { id: m.id, nombre: m.nombre, eco: m.eco, prioridad: m.prio, ts: m.ts, visto: ahora, desde: ahora };
  if (!v) return nuevo;
  if (v.id === m.id) return { ...v, visto: ahora, prioridad: m.prio };
  // «sigo» de alguien que no tiene la palabra: solo cuenta si le gana (caso de mensajes cruzados).
  return ganaA(nuevo, v) ? nuevo : v;
}

/** Quien habla se desconectó: se libera el canal. */
export function salio(e: Estado, id: string): Estado {
  return e && e.id === id ? null : e;
}

export function codifica(m: MensajeTurno): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(m));
}

export function decodifica(b: Uint8Array): MensajeTurno | null {
  try {
    const m = JSON.parse(new TextDecoder().decode(b));
    if (m && (m.t === "toma" || m.t === "sigo") && typeof m.id === "string" && typeof m.ts === "number") {
      return { t: m.t, id: m.id, nombre: String(m.nombre ?? ""), eco: String(m.eco ?? ""), prio: m.prio === true, ts: m.ts };
    }
    if (m && m.t === "suelta" && typeof m.id === "string") return { t: "suelta", id: m.id };
  } catch {
    /* mensaje ajeno */
  }
  return null;
}

/** Nombre de la sala privada entre dos personas (mismo orden que el servidor). */
export function salaPrivada(a: string, b: string): string {
  const [x, y] = [a, b].sort();
  return `mtbb-dm-${x}-${y}`;
}
