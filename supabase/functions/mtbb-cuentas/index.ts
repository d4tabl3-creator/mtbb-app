// Dªtªblɛ · Alta de cuentas. Los roles SOLO se asignan aquí, en el servidor.
//
// Acciones (POST { accion, ... }):
//   pasajero_entrar   { nombre, telefono }                         → sin sesión; devuelve credenciales del dispositivo
//   conductora_alta   { nombre, telefono, pin, numero_economico, placas?, marca?, modelo?, color? }  → admin
//   conductora_pin    { conductora_id, pin }                         → admin
//   conductora_activa { conductora_id, activa }                      → admin (baja / reactivación)
//   central_alta      { nombre, correo, clave, rol: central|admin } → admin
//   admin_inicial     { nombre, correo, clave }  + encabezado x-mtbb-arranque → solo si no existe ninguna admin
import { CORS, correoConductora, error, json, normalizaTelefono, quienLlama, servidor, textoLimpio } from "../_compartido/util.ts";

const PIN = /^[0-9]{6}$/;

function claveAleatoria(): string {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return error("Método no permitido", 405);

  let cuerpo: Record<string, unknown>;
  try {
    cuerpo = await req.json();
  } catch {
    return error("Solicitud inválida");
  }
  const sb = servidor();
  const accion = String(cuerpo.accion ?? "");

  // ── Pasajero: nombre + teléfono, sin contraseña visible ──
  if (accion === "pasajero_entrar") {
    const nombre = textoLimpio(cuerpo.nombre);
    const telefono = normalizaTelefono(cuerpo.telefono);
    if (nombre.length < 2) return error("Escribe tu nombre");
    if (!telefono) return error("Teléfono a 10 dígitos");
    const correo = `pasajero.${crypto.randomUUID()}@cuentas.mtbb.datable.com.mx`;
    const clave = claveAleatoria();
    const { data, error: e } = await sb.auth.admin.createUser({
      email: correo, password: clave, email_confirm: true, user_metadata: { app: "mtbb" },
    });
    if (e || !data.user) return error("No se pudo crear la cuenta", 500);
    const { error: e2 } = await sb.from("mtbb_perfiles").insert({ id: data.user.id, rol: "pasajero", nombre, telefono });
    if (e2) {
      await sb.auth.admin.deleteUser(data.user.id);
      return error("No se pudo crear el perfil", 500);
    }
    return json({ correo, clave });
  }

  // ── Primera administradora (una sola vez) ──
  if (accion === "admin_inicial") {
    // Llave de un solo uso guardada en la tabla privada mtbb_arranque (sin acceso desde la app).
    const enviada = req.headers.get("x-mtbb-arranque") ?? "";
    const { data: fila } = await sb.from("mtbb_arranque").select("llave").eq("llave", enviada).maybeSingle();
    if (!enviada || !fila) return error("No autorizado", 401);
    const { count } = await sb.from("mtbb_perfiles").select("id", { count: "exact", head: true }).eq("rol", "admin");
    if ((count ?? 0) > 0) return error("Ya existe una administradora", 409);
    const r = await altaCentral(sb, cuerpo, "admin");
    if (r.status === 200) await sb.from("mtbb_arranque").delete().eq("llave", enviada);
    return r;
  }

  // ── A partir de aquí, solo la administradora ──
  const quien = await quienLlama(req, sb);
  if (!quien) return error("Inicia sesión", 401);
  if (quien.rol !== "admin") return error("Solo la administradora", 403);

  if (accion === "central_alta") {
    const rol = cuerpo.rol === "admin" ? "admin" : "central";
    return await altaCentral(sb, cuerpo, rol);
  }

  if (accion === "conductora_alta") {
    const nombre = textoLimpio(cuerpo.nombre);
    const telefono = normalizaTelefono(cuerpo.telefono);
    const pin = String(cuerpo.pin ?? "");
    const eco = textoLimpio(cuerpo.numero_economico, 12);
    if (nombre.length < 2) return error("Falta el nombre");
    if (!telefono) return error("Teléfono a 10 dígitos");
    if (!PIN.test(pin)) return error("El PIN debe tener 6 dígitos");
    if (!eco) return error("Falta el número económico");

    // Unidad: se reutiliza si ya existe ese número económico.
    let { data: unidad } = await sb.from("mtbb_unidades").select("id").eq("numero_economico", eco).maybeSingle();
    if (!unidad) {
      const r = await sb.from("mtbb_unidades").insert({
        numero_economico: eco,
        placas: textoLimpio(cuerpo.placas, 12) || null,
        marca: textoLimpio(cuerpo.marca, 30) || null,
        modelo: textoLimpio(cuerpo.modelo, 30) || null,
        color: textoLimpio(cuerpo.color, 20) || null,
      }).select("id").single();
      if (r.error) return error("No se pudo crear la unidad", 500);
      unidad = r.data;
    }
    const { data, error: e } = await sb.auth.admin.createUser({
      email: correoConductora(telefono), password: pin, email_confirm: true, user_metadata: { app: "mtbb" },
    });
    if (e || !data.user) {
      return error(/already|registered|exists/i.test(e?.message ?? "") ? "Ese teléfono ya tiene cuenta" : "No se pudo crear la cuenta", 409);
    }
    const p = await sb.from("mtbb_perfiles").insert({ id: data.user.id, rol: "conductora", nombre, telefono });
    const c = p.error ? p : await sb.from("mtbb_conductoras").insert({ perfil_id: data.user.id, unidad_id: unidad!.id });
    if (c.error) {
      await sb.auth.admin.deleteUser(data.user.id);
      return error("No se pudo crear el perfil", 500);
    }
    return json({ id: data.user.id });
  }

  if (accion === "conductora_pin") {
    const id = String(cuerpo.conductora_id ?? "");
    const pin = String(cuerpo.pin ?? "");
    if (!PIN.test(pin)) return error("El PIN debe tener 6 dígitos");
    const { data: c } = await sb.from("mtbb_conductoras").select("perfil_id").eq("perfil_id", id).maybeSingle();
    if (!c) return error("No existe", 404);
    const { error: e } = await sb.auth.admin.updateUserById(id, { password: pin });
    return e ? error("No se pudo cambiar el PIN", 500) : json({ ok: true });
  }

  if (accion === "conductora_activa") {
    const id = String(cuerpo.conductora_id ?? "");
    const activa = cuerpo.activa === true;
    const { error: e } = await sb.from("mtbb_conductoras")
      .update({ activa, estado: "fuera", actualizado: new Date().toISOString() }).eq("perfil_id", id);
    if (e) return error("No se pudo actualizar", 500);
    await sb.auth.admin.updateUserById(id, { ban_duration: activa ? "none" : "876000h" });
    if (!activa) await sb.from("mtbb_ubicaciones").delete().eq("conductora_id", id);
    return json({ ok: true });
  }

  return error("Acción desconocida");
});

async function altaCentral(sb: ReturnType<typeof servidor>, cuerpo: Record<string, unknown>, rol: "central" | "admin") {
  const nombre = textoLimpio(cuerpo.nombre);
  const correo = String(cuerpo.correo ?? "").trim().toLowerCase();
  const clave = String(cuerpo.clave ?? "");
  if (nombre.length < 2) return error("Falta el nombre");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) return error("Correo inválido");
  if (clave.length < 10) return error("La contraseña debe tener al menos 10 caracteres");
  const { data, error: e } = await sb.auth.admin.createUser({
    email: correo, password: clave, email_confirm: true, user_metadata: { app: "mtbb" },
  });
  if (e || !data.user) return error("No se pudo crear la cuenta", 409);
  const p = await sb.from("mtbb_perfiles").insert({ id: data.user.id, rol, nombre });
  if (p.error) {
    await sb.auth.admin.deleteUser(data.user.id);
    return error("No se pudo crear el perfil", 500);
  }
  return json({ id: data.user.id });
}
