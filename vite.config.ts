import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["img/*.png", "f/*.woff2"],
      manifest: {
        id: "/",
        name: "Unión de Mujeres Transportistas Bahía de Banderas",
        short_name: "Mujeres Transportistas",
        description: "Viajes seguros y radio de la Unión de Mujeres Transportistas Bahía de Banderas.",
        lang: "es-MX",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#2a0d3d",
        theme_color: "#2a0d3d",
        icons: [
          { src: "/img/icono-192.png", sizes: "192x192", type: "image/png" },
          { src: "/img/icono-512.png", sizes: "512x512", type: "image/png" },
          { src: "/img/icono-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        navigateFallback: "/index.html",
        globPatterns: ["**/*.{js,css,html,png,woff2,svg}"],
        runtimeCaching: [
          {
            // Teselas del mapa: caché para no exceder la política de uso de OpenStreetMap.
            urlPattern: /^https:\/\/tile\.openstreetmap\.org\/.*/,
            handler: "CacheFirst",
            options: { cacheName: "teselas", expiration: { maxEntries: 2000, maxAgeSeconds: 60 * 60 * 24 * 14 } },
          },
        ],
      },
    }),
  ],
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
