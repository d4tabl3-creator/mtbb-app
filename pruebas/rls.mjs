// Dªtªblɛ · Prueba de seguridad por filas (RLS) contra la base real.
// Crea dos pasajeros de prueba, A pide un viaje y se verifica que B no puede verlo,
// ni su código de abordaje, ni cancelarlo; tampoco puede cambiarse el rol ni dar altas.
// Uso: node --env-file=.env.local pruebas/rls.mjs
import { createClient } from "@supabase/supabase-js";

const url = process.env.VITE_SUPABASE_URL;
const llave = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
let fallas = 0;
const ok = (cond, texto) => { console.log(`${cond ? "✓" : "✗"} ${texto}`); if (!cond) fallas++; };

async function pasajero(nombre) {
  const r = await fetch(`${url}/functions/v1/mtbb-cuentas`, {
    method: "POST", headers: { apikey: llave, "Content-Type": "application/json" },
    body: JSON.stringify({ accion: "pasajero_entrar", nombre, telefono: "0000000000" }),
  });
  const c = await r.json();
  const sb = createClient(url, llave, { auth: { persistSession: false } });
  const { error } = await sb.auth.signInWithPassword({ email: c.correo, password: c.clave });
  if (error) throw error;
  return sb;
}

const anon = createClient(url, llave, { auth: { persistSession: false } });
const A = await pasajero("PRUEBA RLS A");
const B = await pasajero("PRUEBA RLS B");

const { data: viaje, error: e1 } = await A.rpc("mtbb_pedir_viaje", {
  p_origen_lat: 20.699, p_origen_lng: -105.296, p_origen_texto: "Prueba",
  p_destino_lat: 20.756, p_destino_lng: -105.333, p_destino_texto: "Prueba",
});
ok(!e1 && viaje, "A puede pedir un viaje (precio calculado en el servidor)");

const { data: deA } = await A.from("mtbb_viajes_app").select("id");
ok(deA?.some((v) => v.id === viaje), "A ve su propio viaje");

const { data: deB } = await B.from("mtbb_viajes_app").select("id");
ok((deB ?? []).length === 0, "B NO ve los viajes de A");

const { data: codA } = await A.rpc("mtbb_mi_codigo", { p_viaje: viaje });
ok(/^\d{4}$/.test(codA ?? ""), "A ve su código de abordaje");
const { data: codB } = await B.rpc("mtbb_mi_codigo", { p_viaje: viaje });
ok(codB === null, "B NO ve el código de abordaje de A");
const { data: codigos } = await B.from("mtbb_viajes_codigos").select("*");
ok((codigos ?? []).length === 0, "B NO lee la tabla de códigos");

const { error: eCancel } = await B.rpc("mtbb_cancelar_viaje", { p_viaje: viaje });
ok(!!eCancel, "B NO puede cancelar el viaje de A");

const { error: eRol } = await B.from("mtbb_perfiles").update({ rol: "admin" }).neq("id", "00000000-0000-0000-0000-000000000000");
ok(!!eRol, "B NO puede cambiarse el rol");

const { error: eIns } = await B.from("mtbb_viajes_app").insert({ pasajero_id: "00000000-0000-0000-0000-000000000000" });
ok(!!eIns, "B NO puede insertar viajes directo (solo con la función que calcula el precio)");

const { data: perfilesAnon, error: eAnon } = await anon.from("mtbb_perfiles").select("id");
ok(!!eAnon || (perfilesAnon ?? []).length === 0, "Sin sesión no se lee ningún perfil");

const { data: ubicB } = await B.from("mtbb_ubicaciones").select("*");
ok((ubicB ?? []).length === 0, "Un pasajero sin viaje asignado NO ve ubicaciones de conductoras");

await A.rpc("mtbb_cancelar_viaje", { p_viaje: viaje });
console.log(fallas ? `\n${fallas} prueba(s) fallaron` : "\nTodas las pruebas de RLS pasaron.");
process.exit(fallas ? 1 : 0);
