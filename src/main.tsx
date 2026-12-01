import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ProveedorIdioma } from "./lib/idioma";
import { ProveedorSesion } from "./lib/sesion";
import { Inicio } from "./paginas/Inicio";
const Pasajero = lazy(() => import("./paginas/Pasajero").then((m) => ({ default: m.Pasajero })));
const Conductora = lazy(() => import("./paginas/Conductora").then((m) => ({ default: m.Conductora })));
const Central = lazy(() => import("./paginas/Central").then((m) => ({ default: m.Central })));
const ViajeCompartido = lazy(() => import("./paginas/ViajeCompartido").then((m) => ({ default: m.ViajeCompartido })));
import "./estilos.css";

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <ProveedorIdioma>
      <ProveedorSesion>
        <BrowserRouter>
          <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Inicio />} />
            <Route path="/pasajero" element={<Pasajero />} />
            <Route path="/conductora" element={<Conductora />} />
            <Route path="/central" element={<Central />} />
            <Route path="/v/:token" element={<ViajeCompartido />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
        </BrowserRouter>
      </ProveedorSesion>
    </ProveedorIdioma>
  </StrictMode>,
);
