/** Deja solo dígitos; acepta 10 dígitos (México) o 12–13 con lada de país. Igual que en el servidor. */
export function normalizaTelefono(t: string): string | null {
  const d = String(t ?? "").replace(/\D/g, "");
  if (d.length === 10) return d;
  if (d.length === 12 && d.startsWith("52")) return d.slice(2);
  if (d.length === 13 && d.startsWith("521")) return d.slice(3);
  return null;
}

/** Cuenta interna de la conductora (no es un correo real; nunca recibe mensajes). */
export function correoConductora(telefono: string): string {
  return `conductora.${telefono}@cuentas.mtbb.datable.com.mx`;
}

export function pinValido(pin: string): boolean {
  return /^[0-9]{6}$/.test(pin);
}

/** 3221234567 → 322 123 4567 */
export function formatoTelefono(t: string | null | undefined): string {
  const d = (t ?? "").replace(/\D/g, "");
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : d;
}
