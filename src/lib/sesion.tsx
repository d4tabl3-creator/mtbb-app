import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { funcion, sb } from "./supabase";
import { correoConductora, normalizaTelefono } from "./telefono";

export type Rol = "pasajero" | "conductora" | "central" | "admin";
export interface Perfil {
  id: string;
  rol: Rol;
  nombre: string;
  telefono: string | null;
  foto_url: string | null;
}

const PASAJERO = "mtbb_pasajero"; // credenciales del dispositivo del pasajero

interface Valor {
  cargando: boolean;
  sesion: Session | null;
  perfil: Perfil | null;
  entrarPasajero: (nombre: string, telefono: string) => Promise<void>;
  reentrarPasajero: () => Promise<boolean>;
  entrarConductora: (telefono: string, pin: string) => Promise<void>;
  entrarCentral: (correo: string, clave: string) => Promise<void>;
  salir: () => Promise<void>;
}

const Ctx = createContext<Valor | null>(null);

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [sesion, setSesion] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [cargando, setCargando] = useState(true);

  const cargarPerfil = useCallback(async (s: Session | null) => {
    if (!s) { setPerfil(null); return; }
    const { data } = await sb.from("mtbb_perfiles").select("id, rol, nombre, telefono, foto_url").eq("id", s.user.id).maybeSingle();
    setPerfil((data as Perfil) ?? null);
  }, []);

  useEffect(() => {
    let vivo = true;
    sb.auth.getSession().then(async ({ data }) => {
      if (!vivo) return;
      setSesion(data.session);
      await cargarPerfil(data.session);
      setCargando(false);
    });
    const { data: sub } = sb.auth.onAuthStateChange((evento, s) => {
      setSesion(s);
      if (evento === "SIGNED_IN" || evento === "SIGNED_OUT" || evento === "USER_UPDATED") void cargarPerfil(s);
    });
    return () => { vivo = false; sub.subscription.unsubscribe(); };
  }, [cargarPerfil]);

  const entrarCon = async (email: string, password: string) => {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    await cargarPerfil(data.session);
  };

  const valor: Valor = {
    cargando,
    sesion,
    perfil,
    async entrarPasajero(nombre, telefono) {
      const tel = normalizaTelefono(telefono);
      if (!tel) throw new Error("tel");
      const c = await funcion<{ correo: string; clave: string }>("mtbb-cuentas", { accion: "pasajero_entrar", nombre, telefono: tel });
      try { localStorage.setItem(PASAJERO, JSON.stringify(c)); } catch { /* */ }
      await entrarCon(c.correo, c.clave);
    },
    async reentrarPasajero() {
      try {
        const g = JSON.parse(localStorage.getItem(PASAJERO) || "null");
        if (!g?.correo || !g?.clave) return false;
        await entrarCon(g.correo, g.clave);
        return true;
      } catch {
        return false;
      }
    },
    async entrarConductora(telefono, pin) {
      const tel = normalizaTelefono(telefono);
      if (!tel) throw new Error("tel");
      await entrarCon(correoConductora(tel), pin);
    },
    async entrarCentral(correo, clave) {
      await entrarCon(correo.trim().toLowerCase(), clave);
    },
    async salir() {
      await sb.auth.signOut();
      setPerfil(null);
    },
  };
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useSesion(): Valor {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSesion fuera del proveedor");
  return v;
}

export function esCentral(rol: Rol | undefined) {
  return rol === "central" || rol === "admin";
}
