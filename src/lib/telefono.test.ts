import { describe, expect, it } from "vitest";
import { correoConductora, formatoTelefono, normalizaTelefono, pinValido } from "./telefono";

describe("teléfono y PIN", () => {
  it("normaliza números de México", () => {
    expect(normalizaTelefono("322 123 4567")).toBe("3221234567");
    expect(normalizaTelefono("+52 322 123 4567")).toBe("3221234567");
    expect(normalizaTelefono("+521 322 123 4567")).toBe("3221234567");
    expect(normalizaTelefono("12345")).toBeNull();
  });
  it("PIN de 6 dígitos", () => {
    expect(pinValido("012345")).toBe(true);
    expect(pinValido("12345")).toBe(false);
    expect(pinValido("12345a")).toBe(false);
  });
  it("cuenta interna y formato", () => {
    expect(correoConductora("3221234567")).toBe("conductora.3221234567@cuentas.mtbb.datable.com.mx");
    expect(formatoTelefono("3221234567")).toBe("322 123 4567");
  });
});
