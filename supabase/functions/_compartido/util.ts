// Dªtªblɛ · utilidades compartidas de las funciones del servidor.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-mtbb-arranque",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(cuerpo: unknown, estado = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

export function error(mensaje: string, estado = 400): Response {
  return json({ error: mensaje }, estado);
}

/** Cliente con permisos de servidor (nunca sale del servidor). */
export function servidor(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface Quien {
  id: string;
  rol: "pasajero" | "conductora" | "central" | "admin";
  nombre: string;
}

/** Identifica a quien llama a partir de su sesión. */
export async function quienLlama(req: Request, sb: SupabaseClient): Promise<Quien | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error: e } = await sb.auth.getUser(token);
  if (e || !data.user) return null;
  const { data: perfil } = await sb.from("mtbb_perfiles").select("id, rol, nombre").eq("id", data.user.id).maybeSingle();
  return (perfil as Quien) ?? null;
}

/** Deja solo dígitos; acepta 10 dígitos (México) o 12–13 con lada de país. */
export function normalizaTelefono(t: unknown): string | null {
  const d = String(t ?? "").replace(/\D/g, "");
  if (d.length === 10) return d;
  if (d.length === 12 && d.startsWith("52")) return d.slice(2);
  if (d.length === 13 && d.startsWith("521")) return d.slice(3);
  return null;
}

export function correoConductora(telefono: string): string {
  return `conductora.${telefono}@cuentas.mtbb.datable.com.mx`;
}

export function textoLimpio(t: unknown, max = 80): string {
  return String(t ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}
