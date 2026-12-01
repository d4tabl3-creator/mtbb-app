import { Link, Navigate } from "react-router-dom";
import { Encabezado } from "../componentes/Encabezado";
import { useT } from "../lib/idioma";
import { esCentral, useSesion } from "../lib/sesion";

export function Inicio() {
  const t = useT();
  const { perfil, cargando } = useSesion();
  if (!cargando && perfil) {
    if (perfil.rol === "conductora") return <Navigate to="/conductora" replace />;
    if (esCentral(perfil.rol)) return <Navigate to="/central" replace />;
    return <Navigate to="/pasajero" replace />;
  }
  return (
    <div className="pagina">
      <Encabezado />
      <main className="contenido">
        <div className="portada">
          <img src="/img/logo.png" alt={t("Logo de la Unión", "Union logo")} />
          <h1>{t("Unión de Mujeres Transportistas Bahía de Banderas", "Women Drivers Union of Bahía de Banderas")}</h1>
          <p>{t("Taxi conducido por mujeres. Precio cerrado antes de confirmar.", "Taxi service driven by women. Fixed price before you confirm.")}</p>
        </div>
        <div className="botones">
          <Link className="boton grande primario" to="/pasajero">🚕 {t("Pedir un viaje", "Request a ride")}</Link>
          <Link className="boton grande" to="/conductora">🪪 {t("Soy conductora", "I'm a driver")}</Link>
          <Link className="boton" to="/central">🛰️ {t("Central de la Unión", "Union dispatch")}</Link>
        </div>
        <p className="nota" style={{ textAlign: "center" }}>
          {t("Emergencias: 911", "Emergency: 911")}
        </p>
      </main>
    </div>
  );
}
