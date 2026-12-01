import { describe, expect, it } from "vitest";
import { aplicar, codifica, decodifica, ganaA, MAX_MS, puedoTomar, salaPrivada, salio, VENCE_MS, vigente, type MensajeTurno } from "./turno";

const toma = (id: string, ts: number, prio = false): MensajeTurno => ({ t: "toma", id, nombre: id, eco: "", prio, ts });
const sigo = (id: string, ts: number): MensajeTurno => ({ t: "sigo", id, nombre: id, eco: "", prio: false, ts });

describe("turno de palabra", () => {
  it("canal libre: la primera toma gana", () => {
    const e = aplicar(null, toma("ana", 100), 100);
    expect(e?.id).toBe("ana");
    expect(puedoTomar(e, "bety", false, 200)).toBe(false);
    expect(puedoTomar(e, "ana", false, 200)).toBe(true);
  });

  it("dos presionan casi a la vez: gana la marca de tiempo menor, en todos los teléfonos", () => {
    const a = toma("ana", 1000);
    const b = toma("bety", 1005);
    const enTelA = aplicar(aplicar(null, a, 1000), b, 1010);
    const enTelB = aplicar(aplicar(null, b, 1005), a, 1012);
    expect(enTelA?.id).toBe("ana");
    expect(enTelB?.id).toBe("ana");
  });

  it("empate exacto: gana el id menor", () => {
    expect(ganaA({ id: "a", prioridad: false, ts: 5 }, { id: "b", prioridad: false, ts: 5 })).toBe(true);
    expect(ganaA({ id: "b", prioridad: false, ts: 5 }, { id: "a", prioridad: false, ts: 5 })).toBe(false);
  });

  it("la central interrumpe a una conductora, pero no al revés", () => {
    const e = aplicar(null, toma("ana", 100), 100);
    expect(puedoTomar(e, "central", true, 150)).toBe(true);
    const e2 = aplicar(e, toma("central", 150, true), 150);
    expect(e2?.id).toBe("central");
    expect(puedoTomar(e2, "ana", false, 160)).toBe(false);
    expect(aplicar(e2, toma("ana", 160), 160)?.id).toBe("central");
  });

  it("suelta libera solo si la manda quien habla", () => {
    const e = aplicar(null, toma("ana", 100), 100);
    expect(aplicar(e, { t: "suelta", id: "bety" }, 200)?.id).toBe("ana");
    expect(aplicar(e, { t: "suelta", id: "ana" }, 200)).toBeNull();
  });

  it("si se corta la señal, el canal se libera solo", () => {
    const e = aplicar(null, toma("ana", 100), 100);
    expect(vigente(e, 100 + VENCE_MS - 1)?.id).toBe("ana");
    expect(vigente(e, 100 + VENCE_MS + 1)).toBeNull();
    expect(puedoTomar(e, "bety", false, 100 + VENCE_MS + 1)).toBe(true);
  });

  it("«sigo» mantiene la palabra viva", () => {
    let e = aplicar(null, toma("ana", 0), 0);
    for (let t = 1000; t <= 10_000; t += 1000) e = aplicar(e, sigo("ana", 0), t);
    expect(vigente(e, 10_000 + VENCE_MS - 1)?.id).toBe("ana");
  });

  it("nadie habla más del máximo aunque mande «sigo»", () => {
    let e = aplicar(null, toma("ana", 0), 0);
    for (let t = 1000; t <= MAX_MS; t += 1000) e = aplicar(e, sigo("ana", 0), t);
    expect(vigente(e, MAX_MS)?.id).toBe("ana");
    expect(vigente(e, MAX_MS + 1)).toBeNull();
  });

  it("si quien habla sale de la sala, se libera", () => {
    const e = aplicar(null, toma("ana", 100), 100);
    expect(salio(e, "bety")?.id).toBe("ana");
    expect(salio(e, "ana")).toBeNull();
  });

  it("codifica y decodifica; ignora mensajes ajenos", () => {
    const m = toma("ana", 42, true);
    expect(decodifica(codifica(m))).toEqual(m);
    expect(decodifica(new TextEncoder().encode('{"t":"otro"}'))).toBeNull();
    expect(decodifica(new TextEncoder().encode("no es json"))).toBeNull();
  });

  it("sala privada: mismo nombre sin importar quién llama", () => {
    expect(salaPrivada("b", "a")).toBe("mtbb-dm-a-b");
    expect(salaPrivada("a", "b")).toBe("mtbb-dm-a-b");
  });
});
