import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string;
const llave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

if (!url || !llave) {
  // Se ve en la consola del navegador si faltan las variables de entorno.
  console.error("Faltan VITE_SUPABASE_URL o VITE_SUPABASE_PUBLISHABLE_KEY (ver DOCUMENTACION.md).");
}

export const sb = createClient(url, llave, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "mtbb_sesion" },
  realtime: { params: { eventsPerSecond: 10 } },
});

/** Llama a una función del servidor y devuelve el JSON o lanza un Error con el mensaje en español. */
export async function funcion<T>(nombre: string, cuerpo: unknown, extraHeaders?: Record<string, string>): Promise<T> {
  const { data: s } = await sb.auth.getSession();
  const r = await fetch(`${url}/functions/v1/${nombre}`, {
    method: "POST",
    headers: {
      apikey: llave,
      "Content-Type": "application/json",
      ...(s.session ? { Authorization: `Bearer ${s.session.access_token}` } : {}),
      ...extraHeaders,
    },
    body: JSON.stringify(cuerpo),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
  return d as T;
}
