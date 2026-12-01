import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface Marca {
  id: string;
  lat: number;
  lng: number;
  tipo: "origen" | "destino" | "unidad" | "unidad-ocupada" | "viaje";
  texto?: string;
}
export interface ZonaMapa {
  id: string;
  nombre: string;
  poligono: GeoJSON.Geometry;
}

// Centro de Bahía de Banderas.
export const CENTRO_BAHIA: [number, number] = [20.745, -105.33];

const colores: Record<Marca["tipo"], string> = {
  origen: "#1f9d55",
  destino: "#c2185b",
  unidad: "#f8c9de",
  "unidad-ocupada": "#b39ddb",
  viaje: "#ffd54f",
};

function icono(tipo: Marca["tipo"], texto?: string) {
  const etiqueta = texto ? `<span class="marca-texto">${texto.replace(/[<>&]/g, "")}</span>` : "";
  return L.divIcon({
    className: "",
    html: `<div class="marca marca-${tipo}" style="--c:${colores[tipo]}"></div>${etiqueta}`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

export function Mapa({ marcas = [], zonas = [], alTocar, centro, alto = 320 }: {
  marcas?: Marca[];
  zonas?: ZonaMapa[];
  alTocar?: (lat: number, lng: number) => void;
  centro?: [number, number] | null;
  alto?: number | string;
}) {
  const div = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const capaMarcas = useRef<L.LayerGroup | null>(null);
  const capaZonas = useRef<L.LayerGroup | null>(null);
  const encuadrado = useRef(false);
  const tocar = useRef(alTocar);
  tocar.current = alTocar;

  useEffect(() => {
    if (!div.current || mapa.current) return;
    const m = L.map(div.current, { zoomControl: true, attributionControl: true }).setView(CENTRO_BAHIA, 11);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "© OpenStreetMap",
    }).addTo(m);
    capaZonas.current = L.layerGroup().addTo(m);
    capaMarcas.current = L.layerGroup().addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => tocar.current?.(e.latlng.lat, e.latlng.lng));
    mapa.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(div.current);
    return () => { ro.disconnect(); m.remove(); mapa.current = null; };
  }, []);

  useEffect(() => {
    const g = capaZonas.current;
    if (!g) return;
    g.clearLayers();
    const limites = L.latLngBounds([]);
    for (const z of zonas) {
      const capa = L.geoJSON(z.poligono as GeoJSON.GeoJsonObject, {
        style: { color: "#4b1d6b", weight: 1.5, fillColor: "#f8c9de", fillOpacity: 0.18 },
        interactive: false,
      }).addTo(g);
      limites.extend(capa.getBounds());
    }
    // La primera vez, encuadrar todas las zonas de servicio.
    if (!encuadrado.current && limites.isValid() && mapa.current) {
      mapa.current.fitBounds(limites, { padding: [12, 12] });
      encuadrado.current = true;
    }
  }, [zonas]);

  useEffect(() => {
    const g = capaMarcas.current;
    if (!g) return;
    g.clearLayers();
    for (const m of marcas) L.marker([m.lat, m.lng], { icon: icono(m.tipo, m.texto), interactive: false }).addTo(g);
  }, [marcas]);

  useEffect(() => {
    if (centro && mapa.current) mapa.current.setView(centro, Math.max(mapa.current.getZoom(), 14));
  }, [centro]);

  return <div ref={div} className="mapa" style={{ height: alto }} />;
}
