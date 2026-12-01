import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type Idioma = "es" | "en";
const CLAVE = "mtbb_idioma";

function inicial(): Idioma {
  try {
    const g = localStorage.getItem(CLAVE);
    if (g === "es" || g === "en") return g;
  } catch { /* sin almacenamiento */ }
  return /^en/i.test(navigator.language || "") ? "en" : "es";
}

const Ctx = createContext<{ idioma: Idioma; cambiar: (i: Idioma) => void }>({ idioma: "es", cambiar: () => {} });

export function ProveedorIdioma({ children }: { children: ReactNode }) {
  const [idioma, setIdioma] = useState<Idioma>(inicial);
  useEffect(() => {
    document.documentElement.lang = idioma === "es" ? "es-MX" : "en";
    try { localStorage.setItem(CLAVE, idioma); } catch { /* */ }
  }, [idioma]);
  return <Ctx.Provider value={{ idioma, cambiar: setIdioma }}>{children}</Ctx.Provider>;
}

export function useIdioma() {
  return useContext(Ctx);
}

/** t("Texto en español", "English text"): cada texto se escribe en los dos idiomas en el mismo lugar. */
export function useT() {
  const { idioma } = useContext(Ctx);
  // Misma función mientras no cambie el idioma (evita repetir efectos que dependen de ella).
  return useCallback((es: string, en: string) => (idioma === "en" ? en : es), [idioma]);
}

export function SelectorIdioma() {
  const { idioma, cambiar } = useIdioma();
  return (
    <div className="idioma" role="group" aria-label="Idioma / Language">
      <button className={idioma === "es" ? "activo" : ""} onClick={() => cambiar("es")} aria-pressed={idioma === "es"}>ES</button>
      <button className={idioma === "en" ? "activo" : ""} onClick={() => cambiar("en")} aria-pressed={idioma === "en"}>EN</button>
    </div>
  );
}
