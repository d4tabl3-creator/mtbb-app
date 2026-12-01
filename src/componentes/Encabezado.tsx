import { Link } from "react-router-dom";
import { SelectorIdioma, useT } from "../lib/idioma";
import { useSesion } from "../lib/sesion";

export function Encabezado({ subtitulo, salir = false }: { subtitulo?: string; salir?: boolean }) {
  const t = useT();
  const { salir: cerrarSesion } = useSesion();
  return (
    <header className="encabezado">
      <Link to="/" aria-label={t("Inicio", "Home")}><img src="/img/logo-sm.png" alt="" /></Link>
      <div className="titulo">
        <strong>{t("Mujeres Transportistas", "Women Drivers Union")}</strong>
        <span>{subtitulo ?? "Bahía de Banderas"}</span>
      </div>
      <SelectorIdioma />
      {salir && (
        <button className="boton chico" onClick={() => void cerrarSesion()}>{t("Salir", "Sign out")}</button>
      )}
    </header>
  );
}

export function Cargando() {
  const t = useT();
  return <div className="contenido"><p>{t("Cargando…", "Loading…")}</p></div>;
}
