import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig(({ mode }) => ({
  base: "./", // Crítico para cargar archivos con el protocolo file:// de Electron en producción
  server: {
    port: 5173,
    strictPort: false, // Habilitar fallback dinámico si el puerto 5173 ya está en uso
    hmr: {
      overlay: false,
    },
  },
  build: {
    outDir: "dist/renderer",
    emptyOutDir: true,
  },
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
}));
