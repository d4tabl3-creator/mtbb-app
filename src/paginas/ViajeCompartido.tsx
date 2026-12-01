import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Encabezado } from "../componentes/Encabezado";
import { Mapa } from "../componentes/Mapa";
import { useT } from "../lib/idioma";
import { sb } from "../lib/supabase";

interface Datos { estado: string; conductora: string | null; numero_economico: string | null; placas: string | null; lat: number | null; lng: number | null; actualizado: string | null; destino_texto: string | null }

/** Liga pública para seguir un viaje. Deja de funcionar cuando el viaje termina. */
export function ViajeCompartido() {
  const t = useT();
  const { token = "" } = useParams();
  const [d, setD] = useState<Datos | null | undefined>(undefined);
  const [linea, setLinea] = useState("");

  useEffect(() => {
    if (!/^[0-9a-f]{24}$/.test(token)) { setD(null); return; }
    const cargar = () => sb.rpc("mtbb_viaje_compartido", { p_token: token }).then(({ data }) => setD(((data as Datos[]) ?? [])[0] ?? null));
    void cargar();
    const id = setInterval(cargar, 10_000);
    return () => clearInterval(id);
  }, [token]);
  useEffect(() => { setLinea("311 132 52 25"); }, []); // mismo número que el sitio actual; POR CONFIRMAR con la Unión

  return (
    <div className="pagina"><Encabezado subtitulo={t("Viaje en vivo", "Live ride")} />
      <main className="contenido">
        {d === undefined ? <p>{t("Buscando el viaje…", "Finding the ride…")}</p>
          : d === null ? <div className="tarjeta">{t("Este viaje terminó o la liga ya expiró.", "This ride has ended or the link has expired.")}</div>
          : (
            <>
              <div className="tarjeta">
                <strong>{d.conductora ? t(`Viaja con ${d.conductora}`, `Riding with ${d.conductora}`) : t("Buscando unidad…", "Finding a car…")}</strong>
                {d.numero_economico && <div className="nota">{t("Unidad", "Unit")} {d.numero_economico}{d.placas ? ` · ${t("placas", "plates")} ${d.placas}` : ""}</div>}
                {d.destino_texto && <div className="nota">{t("Destino", "Destination")}: {d.destino_texto}</div>}
              </div>
              {d.lat != null && d.lng != null
                ? <Mapa alto={360} marcas={[{ id: "u", lat: d.lat, lng: d.lng, tipo: "unidad" }]} centro={[d.lat, d.lng]} />
                : <p className="nota">{t("La ubicación aparece cuando se asigna la unidad.", "The location appears once a car is assigned.")}</p>}
              <p className="nota">{t("Se actualiza sola cada 10 segundos.", "Updates every 10 seconds.")}</p>
            </>
          )}
        <p className="nota">{t("Emergencias 911", "Emergency 911")} · {t("Línea de las Mujeres", "Women's Hotline")} {linea}</p>
      </main>
    </div>
  );
}
