import { describe, expect, it } from "vitest";
import { dinero, fechaHora } from "./formato";

describe("formato", () => {
  it("pesos mexicanos sin centavos", () => {
    expect(dinero(560).replace(/\s/g, "")).toBe("$560");
    expect(dinero("1060.00").replace(/\s/g, "")).toBe("$1,060");
    expect(dinero(null)).toBe("—");
  });
  it("fecha en hora de Bahía de Banderas", () => {
    expect(fechaHora("2026-12-01T18:00:00Z")).toMatch(/12:00/);
    expect(fechaHora("no")).toBe("");
  });
});
