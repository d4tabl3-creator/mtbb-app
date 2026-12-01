// Dªtªblɛ · Pase de acceso al radio (LiveKit).
// La clave secreta del servidor de voz vive SOLO aquí, como secreto de la función.
// Para cambiar de LiveKit Cloud a un servidor propio basta con cambiar los tres secretos:
//   LIVEKIT_URL (wss://…), LIVEKIT_API_KEY, LIVEKIT_API_SECRET
//
// POST { canal: "general" }                 → sala mtbb-general
// POST { canal: "dm", con: "<id usuaria>" } → sala mtbb-dm-{idMenor}-{idMayor}
import { AccessToken } from "npm:livekit-server-sdk@2.13.3";
import { CORS, error, json, quienLlama, servidor } from "../_compartido/util.ts";

const FLOTILLA = new Set(["conductora", "central", "admin"]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return error("Método no permitido", 405);

  const url = Deno.env.get("LIVEKIT_URL");
  const key = Deno.env.get("LIVEKIT_API_KEY");
  const secret = Deno.env.get("LIVEKIT_API_SECRET");
  if (!url || !key || !secret) return error("El radio todavía no está configurado", 503);

  const sb = servidor();
  const quien = await quienLlama(req, sb);
  if (!quien) return error("Inicia sesión", 401);
  if (!FLOTILLA.has(quien.rol)) return error("El radio es solo para conductoras y central", 403);

  // Conductora dada de baja: sin radio.
  let eco = "";
  if (quien.rol === "conductora") {
    const { data: c } = await sb.from("mtbb_conductoras")
      .select("activa, mtbb_unidades(numero_economico)").eq("perfil_id", quien.id).maybeSingle();
    if (!c?.activa) return error("Cuenta inactiva", 403);
    // deno-lint-ignore no-explicit-any
    eco = (c as any).mtbb_unidades?.numero_economico ?? "";
  }

  let cuerpo: Record<string, unknown> = {};
  try { cuerpo = await req.json(); } catch { /* vacío = general */ }

  let sala = "mtbb-general";
  if (cuerpo.canal === "dm") {
    const con = String(cuerpo.con ?? "");
    if (!/^[0-9a-f-]{36}$/.test(con) || con === quien.id) return error("Canal inválido");
    const { data: otra } = await sb.from("mtbb_perfiles").select("rol").eq("id", con).maybeSingle();
    if (!otra || !FLOTILLA.has(otra.rol)) return error("Esa persona no está en el radio", 404);
    const [a, b] = [quien.id, con].sort();
    sala = `mtbb-dm-${a}-${b}`;
  } else if (cuerpo.canal && cuerpo.canal !== "general") {
    return error("Canal inválido");
  }

  const at = new AccessToken(key, secret, {
    identity: quien.id,
    name: quien.nombre,
    metadata: JSON.stringify({ rol: quien.rol, eco }),
    ttl: "8h",
  });
  at.addGrant({
    room: sala,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    canUpdateOwnMetadata: false,
  });
  return json({ url, token: await at.toJwt(), sala });
});
